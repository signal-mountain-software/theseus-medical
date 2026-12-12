import { dbClient, resolveData } from './AVAUtilities';

jest.mock('./AVAPeople', () => ({ getPerson: jest.fn(), makeName: jest.fn() }));
jest.mock('./AVADateTime', () => ({ makeDate: jest.fn(), isDate: jest.fn() }));
jest.mock('./AVACalendars', () => ({ getOccurenceList: jest.fn() }));
jest.mock('aws-sdk', () => ({
  DynamoDB: { DocumentClient: jest.fn(() => ({ get: jest.fn(), query: jest.fn() })) },
  CognitoIdentityServiceProvider: jest.fn(),
  S3: jest.fn(),
  Polly: jest.fn(),
  Lambda: jest.fn(),
  CloudFront: jest.fn()
}));
jest.mock('aws-sdk/clients/mediaconvert', () => jest.fn());
jest.mock('aws-sdk/clients/stepfunctions', () => jest.fn());

const dictionaryCache = {
  'client::caregiver': { type: 'primary_caregiver' },
  'client::family': { type: 'family_members' }
};

const resolve = (keys, options = {}) => resolveData('client', 'owner', keys, { dictionaryCache, ...options });
const responds = value => ({ promise: () => Promise.resolve(value) });

beforeEach(() => {
  jest.clearAllMocks();
  dbClient.get.mockImplementation(({ Key }) => {
    if (Key.person_id === 'owner') {
      return responds({ Item: { person_id: 'owner', client_id: 'person-client', family_id: 'family1', family_groups: ['family2'] } });
    }
    if (Key.person_id === 'relative') {
      return responds({ Item: { name: { first: 'Alex', last: 'Lee' } } });
    }
    return responds({});
  });
  dbClient.query.mockReturnValue(responds({
    Items: [{
      composite_key: 'family1',
      primary_contact: { id: 'caregiver', name: 'Jordan Smith' },
      other_members: [
        { id: 'owner', name: 'Owner Name' },
        { id: 'relative' },
        { id: 'friend', name: 'Pat Jones' },
      ]
    }]
  }));
});

it('resolves both types from the selected family, preserving name order and excluding the subject', async () => {
  const [caregiver, family] = await resolve(['caregiver', 'family']);
  expect(caregiver.raw).toBe('Jordan Smith');
  expect(caregiver.formatted).toBe('Jordan Smith');
  expect(caregiver.meta).toMatchObject({ path_used: 'primary_contact', status: 'resolved_from_family' });
  expect(family.formatted).toEqual(['Alex Lee', 'Pat Jones']);
  expect(family.raw).toEqual(['Alex Lee', 'Pat Jones']);
  expect(family.details).toEqual({ values: ['Alex Lee', 'Pat Jones'], count: 2 });
  expect(dbClient.query).toHaveBeenCalledTimes(1);
  expect(dbClient.query).toHaveBeenCalledWith(expect.objectContaining({
    TableName: 'FamilyGroups',
    IndexName: 'client-family-index',
    KeyConditionExpression: 'family_id = :f and client_id = :c',
    ExpressionAttributeValues: { ':f': 'family1', ':c': 'person-client' }
  }));
  expect(dbClient.get.mock.calls.map(([params]) => params.Key.person_id)).toEqual(['owner', 'relative']);
});

it('falls back to the first family_groups entry and resolves an id-only caregiver', async () => {
  dbClient.query.mockReturnValue(responds({
    Items: [{ composite_key: 'family2', primary_contact: { id: 'relative', name: '  ' } }]
  }));
  const [caregiver] = await resolve(['caregiver'], {
    recordOverrides: { People: { family_groups: ['family2', 'family3'] } }
  });
  expect(caregiver.formatted).toBe('Alex Lee');
  expect(dbClient.query).toHaveBeenCalledWith(expect.objectContaining({
    ExpressionAttributeValues: { ':f': 'family2', ':c': 'client' }
  }));
  expect(dbClient.get).toHaveBeenCalledTimes(1);
});

it('finds the header across pages instead of mistaking a member row for it', async () => {
  dbClient.query
    .mockReturnValueOnce(responds({ Items: [{ composite_key: 'family1%%owner', record_type: 'person' }], LastEvaluatedKey: { cursor: 'next' } }))
    .mockReturnValueOnce(responds({ Items: [{ composite_key: 'family1', primary_contact: { name: 'Caregiver' } }] }));
  const [caregiver] = await resolve(['caregiver']);
  expect(caregiver.formatted).toBe('Caregiver');
  expect(dbClient.query.mock.calls[1][0].ExclusiveStartKey).toEqual({ cursor: 'next' });
});

it('returns empty values without querying when the person has no family', async () => {
  const [caregiver, family] = await resolve(['caregiver', 'family'], {
    recordOverrides: { People: { person_id: 'owner' } }
  });
  expect(caregiver.formatted).toBeNull();
  expect(family.formatted).toEqual([]);
  expect(family.meta.status).toBe('unresolved');
  expect(dbClient.query).not.toHaveBeenCalled();
});

it('treats a blank family_id as missing and returns empty results when no header exists', async () => {
  dbClient.query.mockReturnValue(responds({
    Items: [{ composite_key: 'family2%%owner', record_type: 'person' }]
  }));
  const [caregiver, family] = await resolve(['caregiver', 'family'], {
    recordOverrides: { People: { family_id: ' ', family_groups: ['family2'] } }
  });
  expect(dbClient.query).toHaveBeenCalledWith(expect.objectContaining({
    ExpressionAttributeValues: { ':f': 'family2', ':c': 'client' }
  }));
  expect(caregiver.formatted).toBeNull();
  expect(family.formatted).toEqual([]);
});

it('omits unavailable names and reports lookup failures instead of returning IDs', async () => {
  dbClient.query.mockReturnValue(responds({
    Items: [{ composite_key: 'family1', primary_contact: { id: 'missing' }, other_members: [{ id: 'missing' }] }]
  }));
  const [caregiver, family] = await resolve(['caregiver', 'family']);
  expect(caregiver.formatted).toBeNull();
  expect(family.formatted).toEqual([]);

  dbClient.query.mockReturnValueOnce({ promise: () => Promise.reject(new Error('query failed')) });
  await expect(resolve(['caregiver'])).rejects.toThrow('query failed');
});
