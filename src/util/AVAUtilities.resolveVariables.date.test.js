import { makeDate } from './AVADateTime';
import { resolveVariables } from './AVAUtilities';

jest.mock('./AVAPeople', () => ({ getPerson: jest.fn(), makeName: jest.fn() }));
jest.mock('./AVADateTime', () => ({
  makeDate: jest.fn(value => ({ error: false, relative: value, weekday: value })),
  isDate: jest.fn()
}));
jest.mock('./AVACalendars', () => ({ getOccurenceList: jest.fn() }));
jest.mock('aws-sdk', () => ({
  DynamoDB: { DocumentClient: jest.fn() },
  CognitoIdentityServiceProvider: jest.fn(),
  S3: jest.fn(),
  Polly: jest.fn(),
  Lambda: jest.fn(),
  CloudFront: jest.fn()
}));
jest.mock('aws-sdk/clients/mediaconvert', () => jest.fn());
jest.mock('aws-sdk/clients/stepfunctions', () => jest.fn());

function currentTimeNumber() {
  const now = new Date();
  return (now.getHours() * 100) + now.getMinutes();
}

test.each([
  ['sunday', 'saturday'],
  ['today+3', 'today+4']
])('resolves both sides of a time cutoff before parsing dates (%s / %s)', async (before, after) => {
  const now = currentTimeNumber();
  const cutoff = now > 0 ? now - 1 : 0;
  const expected = now > cutoff ? after : before;
  const result = await resolveVariables(`[${before}~${cutoff}~${after}:relative]`, {});

  expect(result).toBe(expected);
  expect(makeDate).toHaveBeenLastCalledWith(expected, {});
});

test('resolves time cutoffs in weekday format inputs', async () => {
  const now = currentTimeNumber();
  const cutoff = now > 0 ? now - 1 : 0;
  const expected = now > cutoff ? 'tomorrow' : 'today';
  const result = await resolveVariables(`[weekday:today~${cutoff}~tomorrow]`, {});

  expect(result).toBe(expected);
  expect(makeDate).toHaveBeenLastCalledWith(expected);
});
