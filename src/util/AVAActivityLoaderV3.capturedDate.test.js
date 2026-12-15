import { getActivityDetail, buildDisplayRows, buildQualifiers } from './AVAActivityLoaderV3';
import { capturedDateKey, preserveCapturedDateRows, selectedCapturedDate } from './AVACapturedDate';
import { dbClient } from './AVAUtilities';

jest.mock('./AVAGroups', () => ({ getMemberList: jest.fn(), prepareTargets: jest.fn(), isMemberOf: jest.fn() }));
jest.mock('./AVADateTime', () => ({
  makeDate: value => {
    const dates = {
      today: { ymd: '2026.01.01', obs: '2026.1.1', absolute_full: 'Thursday' },
      tomorrow: { ymd: '2026.01.02', obs: '2026.1.2', absolute_full: 'Friday' }
    };
    return dates[value] || { error: true };
  }
}));
jest.mock('./AVAUtilities', () => ({
  recordExists: result => !!(result && ((result.Items && result.Items.length) || result.Item)),
  isObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
  deepCopy: value => value == null ? value : JSON.parse(JSON.stringify(value)),
  makeArray: value => Array.isArray(value) ? value : [value],
  makeObj: () => ({}),
  dbClient: { query: jest.fn(), get: jest.fn() },
  cl: jest.fn(),
  resolveVariables: async (value, session, variables = {}) => {
    const withVariables = value.replace(
      /\[%([^%]+)%\]/g, (match, key) => Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : match
    );
    const dateMatch = withVariables.match(/^\[([^:]+):([^\]]+)\]$/);
    if (!dateMatch) { return withVariables; }
    let instruction = dateMatch[1];
    const dateParts = instruction.split('~');
    if (instruction.startsWith('today~')) {
      const now = new Date();
      instruction = ((now.getHours() * 100) + now.getMinutes()) > Number(dateParts[1]) ? dateParts[2] : dateParts[0];
    }
    const date = {
      today: { ymd: '2026.01.01', obs: '2026.1.1', absolute_full: 'Thursday' },
      tomorrow: { ymd: '2026.01.02', obs: '2026.1.2', absolute_full: 'Friday' }
    }[instruction];
    return date ? date[dateMatch[2]] : withVariables;
  }
}));

const expression = '[Choose another day%%Which date?%%|today:obs]';
const state = { session: { client_id: 'client', patient_id: 'patient' }, patient: {} };
const activity = {
  activity_code: 'meal',
  default_value: {
    $date: expression,
    foreignKey: '[Choose another day%%Which date?%%|today:ymd]'
  },
  validation: {
    values: [
      '~includeObservations.date_selection',
      '~includeObservations.details',
      '~includeObservations.entree_[%$date%]'
    ]
  }
};

beforeEach(() => {
  dbClient.query.mockImplementation(query => ({
    promise: () => {
      const key = query.ExpressionAttributeValues[':p'];
      const rows = {
        'client~date_selection': ['Choose another day'],
        'client~details': ['Room number'],
        'client~entree_2026.1.1': ['Soup'],
        'client~entree_2026.1.2': ['Soup', 'Salad']
      }[key] || [];
      return Promise.resolve({ Items: rows.map(observation_code => ({ observation_code })) });
    }
  }));
});

test('preserves activity include order when cleaning expanded observation rows', async () => {
  dbClient.query.mockImplementation(query => ({
    promise: () => {
      const observations = {
        'client~meal_option_selector': ['Which Meal?'],
        'client~meal_delivery_selector': ['Delivery Preference']
      }[query.ExpressionAttributeValues[':p']] || [];
      return Promise.resolve({ Items: observations.map(observation_code => ({ observation_code })) });
    }
  }));
  const result = await getActivityDetail({
    activity_rec: {
      activity_code: 'meal',
      default_value: {},
      validation: {
        values: [
          '~includeObservations.meal_option_selector',
          '~includeObservations.meal_delivery_selector'
        ]
      }
    }
  }, state);

  expect(result.rows).toEqual(['Which Meal?', 'Delivery Preference']);
});

test('reloads date-dependent includes and preserves only unchanged observation responses', async () => {
  const first = await getActivityDetail({ activity_rec: activity }, state);
  expect(first.activityRec.default_object.foreignKey).toBe('2026.01.01');
  const oldRows = await buildDisplayRows(first.rows, first.activityRec.default_object, {}, first.activityRec.value_sources);
  oldRows.find(row => row.text === 'Room number').isChecked = true;
  oldRows.find(row => row.text === 'Room number').userEdited = true;
  oldRows.find(row => row.text === 'Soup').isChecked = true;
  oldRows.find(row => row.text === 'Soup').userEdited = true;

  const key = capturedDateKey(first.activityRec.capturedDateExpressions[0]);
  const next = await getActivityDetail({ activity_rec: first.activityRec.capturedDateSource }, state, { [key]: 'tomorrow' }, { throwOnError: true });
  expect(next.activityRec.default_object.foreignKey).toBe('2026.01.02');
  const newRows = await buildDisplayRows(next.rows, next.activityRec.default_object, {}, next.activityRec.value_sources);
  preserveCapturedDateRows(oldRows, newRows);
  expect(newRows.find(row => row.text === 'Room number').isChecked).toBe(true);
  expect(newRows.find(row => row.text === 'Soup').isChecked).toBe(false);
  expect(newRows.some(row => row.text === 'Salad')).toBe(true);
});

test('reads the selected qualifier and rejects ambiguous selections', () => {
  const row = { isChecked: true, qualSelections: { 'Which date?': { today: false, tomorrow: true } } };
  expect(selectedCapturedDate(row, 'Which date?')).toBe('tomorrow');
  row.qualSelections['Which date?'].today = true;
  expect(() => selectedCapturedDate(row, 'Which date?')).toThrow('Choose only one date');
  row.isChecked = false;
  expect(selectedCapturedDate(row, 'Which date?')).toBe('');
});

test('refreshes captured defaults passed from a menu activity to a child activity', async () => {
  const menuActivity = {
    activity_code: 'menu',
    default_value: {
      activities: {
        global_defaults: {
          $date: expression,
          foreignKey: '[Choose another day%%Which date?%%|today:ymd]'
        },
        column_list: [{ activity_id: 'meal', column_defaults: {} }]
      }
    },
    validation: { values: [] }
  };
  dbClient.get.mockReturnValue({ promise: () => Promise.resolve({ Item: activity }) });
  const first = await getActivityDetail({ activity_rec: menuActivity }, state);
  const dateKey = capturedDateKey(first.activityRec.capturedDateExpressions[0]);
  const next = await getActivityDetail({ activity_rec: first.activityRec.capturedDateSource }, state, { [dateKey]: 'tomorrow' });
  const column = next.activityRec.default_object.activities[0];
  expect(column.column_defaults.foreignKey).toBe('2026.01.02');
  expect(column.activityRec.valid_values_list).toContain('Salad');
  expect(column.activityRec.value_sources).toHaveLength(column.activityRec.valid_values_list.length);
});

test('resolves qualifier labels, defaults, and display values per form load without caching resolved strings', async () => {
  dbClient.query.mockClear();
  const options = [{
    title: 'Order date [%baseDate%]',
    default: '[%baseDate%]',
    max_allowed: 1,
    min_required: 0,
    option: [
      { display: '[%baseDate%]', type: 'checkbox' },
      { display: '[%baseDate1%]', type: 'checkbox' }
    ]
  }];
  dbClient.query.mockImplementation(query => ({
    promise: () => {
      if (query.ExpressionAttributeValues[':o'] === 'options') {
        return Promise.resolve({ Items: [{ display_value: options }] });
      }
      if (query.KeyConditionExpression === 'observation_key = :c') {
        return Promise.resolve({
          Items: [
            { characteristic: 'options', observation_key: 'captured-date-options' },
            { characteristic: 'doc_line:0', display_value: 'Available on [%baseDate%]' },
            { characteristic: 'description', display_value: 'Date [%baseDate%]' }
          ]
        });
      }
      return Promise.resolve({ Items: [] });
    }
  }));

  const first = await buildQualifiers('captured-date-display-test', state.session, {
    baseDate: '2026.01.01',
    baseDate1: '2026.01.02'
  });
  expect(first.data[0].title).toBe('Order date 2026.01.01');
  expect(first.data[0].default).toBe('2026.01.01');
  expect(first.data[0].option.map(option => option.display)).toEqual(['2026.01.01', '2026.01.02']);
  expect(first.selections).toEqual({ 'Order date 2026.01.01': { '2026.01.01': true } });
  expect(first.docLines).toBe('Available on 2026.01.01');
  expect(first.moreInfo.description).toBe('Date 2026.01.01');

  const second = await buildQualifiers('captured-date-display-test', state.session, {
    baseDate: '2026.02.01',
    baseDate1: '2026.02.02'
  });
  expect(second.data[0].option.map(option => option.display)).toEqual(['2026.02.01', '2026.02.02']);
  expect(second.selections).toEqual({ 'Order date 2026.02.01': { '2026.02.01': true } });
  expect(dbClient.query).toHaveBeenCalledTimes(2);
});

test('handles observation items that have detail values but no options qualifier', async () => {
  dbClient.query.mockImplementation(query => ({
    promise: () => Promise.resolve({
      Items: query.ExpressionAttributeValues[':c']
        ? [{ characteristic: 'description', display_value: 'Available [%baseDate%]' }]
        : []
    })
  }));
  const result = await buildQualifiers('qualifier-without-options', state.session, { baseDate: '2026.01.01' });
  expect(result.data).toEqual([]);
  expect(result.selections).toEqual({});
  expect(result.moreInfo.description).toBe('Available 2026.01.01');
});

test('does not silently replace the current activity when an observation load fails', async () => {
  dbClient.query.mockReturnValue({ promise: () => Promise.reject(new Error('offline')) });
  await expect(getActivityDetail({ activity_rec: activity }, state, {}, { throwOnError: true })).rejects.toThrow('offline');
});
