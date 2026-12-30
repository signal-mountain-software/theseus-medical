import React from 'react';
import { fireEvent, render, wait, within } from '@testing-library/react';
import { createTheme, ThemeProvider } from '@material-ui/core/styles';
import MultiObservationFormV3 from './MultiObservationFormV3';
import { buildDisplayRows, getActivityDetail } from '../../util/AVAActivityLoaderV3';
import { getServiceRequests } from '../../util/AVAServiceRequest';

const mockExpression = { row: 'Choose another day', qualifier: 'Which date?', fallback: 'today', format: 'ymd' };
const mockSource = { activity_code: 'service.meal' };
const mockQualifiers = {
  selections: { 'Which date?': { Tomorrow: false } },
  data: [{ title: 'Which date?', max_allowed: 1, option: [{ display: 'Tomorrow', type: 'checkbox' }] }],
  moreInfo: {}
};

jest.mock('../../hooks/useSession', () => () => ({
  state: {
    session: { client_id: 'client', patient_id: 'person', user_id: 'person', service_request_types: {} },
    patient: {}
  }
}));
jest.mock('react-idle-timer', () => ({ useIdleTimer: () => ({ start: jest.fn(), reset: jest.fn() }) }));
jest.mock('use-sound', () => () => [jest.fn()]);
jest.mock('./PersonFilter', () => () => null);
jest.mock('./AVAConfirm', () => () => null);
jest.mock('../../util/AVAStyles', () => ({
  AVATextStyle: () => ({}), AVAclasses: () => ({}), AVADefaults: () => 1
}));
jest.mock('../../util/AVAPeople', () => ({
  getPerson: async id => ({ name: { first: id === 'person' ? 'First' : 'Second', last: 'Person' }, location: '101' }),
  getImage: () => '', makeName: () => ''
}));
jest.mock('../../util/AVADateTime', () => ({
  makeDate: value => ({
    ymd: value === 'Tomorrow' ? '2026.01.02' : '2026.01.01',
    absolute: value === 'Tomorrow' ? 'Fri, Jan 2' : 'Thu, Jan 1'
  })
}));
jest.mock('../../util/AVAUtilities', () => ({
  deepCopy: value => value == null ? value : JSON.parse(JSON.stringify(value)),
  titleCase: value => value || '',
  sentenceCase: value => value || '',
  makeArray: value => Array.isArray(value) ? value : (value ? [value] : []),
  isObject: value => !!value && typeof value === 'object' && !Array.isArray(value),
  isEmpty: value => !value || Object.keys(value).length === 0,
  dbClient: { put: () => ({ promise: () => Promise.resolve() }) },
  resolveVariables: async value => {
    const match = value.match(/^\[(.*):([^\]]+)\]$/);
    if (!match) { return value; }
    if (match[2] === 'ymd') {
      return match[1].toLowerCase() === 'tomorrow' ? '2026.01.02' : '2026.01.01';
    }
    return value;
  },
  cl: jest.fn()
}));
jest.mock('../../util/AVAObservations', () => ({ getActivity: jest.fn() }));
jest.mock('../../util/AVAServiceRequest', () => ({ getServiceRequests: jest.fn(async () => []) }));
jest.mock('../../util/AVAMessages', () => ({}));
jest.mock('../../util/AVAActivityLoaderV3', () => ({
  buildQualifiers: jest.fn(async () => mockQualifiers),
  buildDisplayRows: jest.fn(async (rows, defaults, qualifiers, sources) => rows.map((row, index) => ({
    text: row,
    sourceId: sources[index],
    input: row === 'Room number' ? 'other' : false,
    checkbox: row !== 'Room number',
    isChecked: false,
    observationKey: row === 'Choose another day' ? 'date' : null,
    rowTest: []
  }))),
  getActivityDetail: jest.fn()
}));

beforeEach(() => {
  getActivityDetail.mockReset();
  getServiceRequests.mockClear();
});

test('checks for existing requests again for the selected date', async () => {
  const fact = {
    activity_key: 'service.meal',
    activity_code: 'service.meal',
    capturedDateSource: mockSource,
    capturedDateExpressions: [mockExpression],
    value_sources: ['date-source', 'room-source', 'today-menu']
  };
  getActivityDetail.mockResolvedValueOnce({
    activityRec: {
      ...fact,
      value_sources: ['date-source', 'room-source', 'tomorrow-menu'],
      default_object: { requestType: 'meal', foreignKey: '2026.01.02', checkForDuplicates: true }
    },
    rows: ['Choose another day', 'Room number', 'Salad'],
    qualifiers: {}
  });
  const { getByText } = render(
    <ThemeProvider theme={createTheme({ palette: { confirm: { light: '#fff' } } })}>
      <MultiObservationFormV3
        fact={fact}
        factName='Meal'
        defaultValue={{ requestType: 'meal', foreignKey: '2026.01.01', checkForDuplicates: true }}
        listValues={['Choose another day', 'Room number', 'Soup']}
        qualifiers={{}}
        onClose={jest.fn()}
      />
    </ThemeProvider>
  );
  await wait(() => expect(getByText('Choose another day')).toBeTruthy());
  fireEvent.click(getByText('Choose another day'));
  await wait(() => expect(getByText('Tomorrow')).toBeTruthy());
  fireEvent.click(within(getByText('Tomorrow').parentElement).getByRole('checkbox'));
  await wait(() => expect(getByText('Salad')).toBeTruthy());
  expect(getServiceRequests).toHaveBeenCalledTimes(2);
  expect(getServiceRequests.mock.calls[1][0].foreign_key).toBe('2026.01.02');
});

test('allows the existing-request decision during a date reload', async () => {
  getServiceRequests.mockResolvedValueOnce([]).mockResolvedValueOnce([{ history: [] }]);
  const fact = {
    activity_key: 'service.meal',
    activity_code: 'service.meal',
    capturedDateSource: mockSource,
    capturedDateExpressions: [mockExpression],
    value_sources: ['date-source', 'room-source', 'today-menu']
  };
  getActivityDetail.mockResolvedValueOnce({
    activityRec: {
      ...fact,
      value_sources: ['date-source', 'room-source', 'tomorrow-menu'],
      default_object: { requestType: 'meal', foreignKey: '2026.01.02', checkForDuplicates: true }
    },
    rows: ['Choose another day', 'Room number', 'Salad'],
    qualifiers: {}
  });
  const { getByText } = render(
    <ThemeProvider theme={createTheme({ palette: { confirm: { light: '#fff' } } })}>
      <MultiObservationFormV3
        fact={fact}
        factName='Meal'
        defaultValue={{ requestType: 'meal', foreignKey: '2026.01.01', checkForDuplicates: true }}
        listValues={['Choose another day', 'Room number', 'Soup']}
        qualifiers={{}}
        onClose={jest.fn()}
      />
    </ThemeProvider>
  );
  await wait(() => expect(getByText('Choose another day')).toBeTruthy());
  fireEvent.click(getByText('Choose another day'));
  await wait(() => expect(getByText('Tomorrow')).toBeTruthy());
  fireEvent.click(within(getByText('Tomorrow').parentElement).getByRole('checkbox'));
  await wait(() => expect(getByText('Keep this one and create another one, too')).toBeTruthy());
  fireEvent.click(getByText('Keep this one and create another one, too'));
  await wait(() => expect(getByText('Salad')).toBeTruthy());
});

test('changing the shared date reloads the form and keeps unchanged responses', async () => {
  const initialFact = {
    activity_key: 'service.meal',
    activity_code: 'service.meal',
    capturedDateSource: mockSource,
    capturedDateExpressions: [mockExpression],
    value_sources: ['date-source', 'room-source', 'today-menu']
  };
  getActivityDetail.mockResolvedValueOnce({
    activityRec: {
      ...initialFact,
      value_sources: ['date-source', 'room-source', 'tomorrow-menu'],
      default_object: { requestType: 'meal', foreignKey: '2026.01.02' }
    },
    rows: ['Choose another day', 'Room number', 'Salad'],
    qualifiers: {}
  }).mockResolvedValueOnce({
    activityRec: {
      ...initialFact,
      default_object: { requestType: 'meal', foreignKey: '2026.01.01' }
    },
    rows: ['Choose another day', 'Room number', 'Soup'],
    qualifiers: {}
  });
  const { getByText, getByRole, getAllByRole, queryByText } = render(
    <ThemeProvider theme={createTheme({ palette: { confirm: { light: '#fff' } } })}>
    <MultiObservationFormV3
      fact={initialFact}
      factName='Meal'
      defaultValue={{ requestType: 'meal', foreignKey: '2026.01.01', peopleList: { peopleList: [{ person_id: 'person' }, { person_id: 'person2' }] } }}
      listValues={['Choose another day', 'Room number', 'Soup']}
      qualifiers={{}}
      onClose={jest.fn()}
    />
    </ThemeProvider>
  );
  await wait(() => expect(getByText('Choose another day')).toBeTruthy());
  const originalSoupRow = getByText('Soup').closest('[id^="rowboxwrap_"]');
  fireEvent.change(getByRole('textbox'), { target: { value: '101' } });
  fireEvent.blur(getByRole('textbox'));
  fireEvent.click(getAllByRole('radio')[1]);
  fireEvent.change(getByRole('textbox'), { target: { value: '202' } });
  fireEvent.blur(getByRole('textbox'));
  fireEvent.click(getAllByRole('radio')[0]);
  fireEvent.click(getByText('Choose another day'));
  await wait(() => expect(getByText('Tomorrow')).toBeTruthy());
  fireEvent.click(within(getByText('Tomorrow').parentElement).getByRole('checkbox'));
  await wait(() => expect(getByText('Salad')).toBeTruthy());
  const saladRow = getByText('Salad').closest('[id^="rowboxwrap_"]');
  expect(saladRow).not.toBe(originalSoupRow);
  expect(queryByText('Soup')).toBeNull();
  expect(getByRole('textbox').value).toBe('101');
  expect(within(getByText('Tomorrow').parentElement).getByRole('checkbox').checked).toBe(true);
  fireEvent.click(getAllByRole('radio')[1]);
  expect(getByRole('textbox').value).toBe('202');
  expect(within(getByText('Tomorrow').parentElement).getByRole('checkbox').checked).toBe(true);
  fireEvent.click(within(getByText('Tomorrow').parentElement).getByRole('checkbox'));
  await wait(() => expect(getByText('Soup')).toBeTruthy());
  expect(getByRole('textbox').value).toBe('202');
  fireEvent.click(getAllByRole('radio')[0]);
  expect(getByRole('textbox').value).toBe('101');
  expect(within(getByText('Tomorrow').parentElement).getByRole('checkbox').checked).toBe(false);
  expect(getActivityDetail).toHaveBeenCalledTimes(2);
  expect(getActivityDetail.mock.calls[0][2]).toEqual({ 'Choose another day%%Which date?%%': 'Tomorrow' });
  expect(getActivityDetail.mock.calls[1][2]).toEqual({ 'Choose another day%%Which date?%%': '' });
});

test('restores the previous date and keeps responses when reloading fails', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  getActivityDetail.mockRejectedValueOnce(new Error('offline'));
  const fact = {
    activity_key: 'service.meal',
    activity_code: 'service.meal',
    capturedDateSource: mockSource,
    capturedDateExpressions: [mockExpression],
    value_sources: ['date-source', 'room-source', 'today-menu']
  };
  const { getByText, getByRole } = render(
    <ThemeProvider theme={createTheme({ palette: { confirm: { light: '#fff' } } })}>
      <MultiObservationFormV3
        fact={fact}
        factName='Meal'
        defaultValue={{ requestType: 'meal', foreignKey: '2026.01.01' }}
        listValues={['Choose another day', 'Room number', 'Soup']}
        qualifiers={{}}
        onClose={jest.fn()}
      />
    </ThemeProvider>
  );
  await wait(() => expect(getByText('Choose another day')).toBeTruthy());
  fireEvent.change(getByRole('textbox'), { target: { value: '101' } });
  fireEvent.blur(getByRole('textbox'));
  fireEvent.click(getByText('Choose another day'));
  await wait(() => expect(getByText('Tomorrow')).toBeTruthy());
  fireEvent.click(within(getByText('Tomorrow').parentElement).getByRole('checkbox'));
  await wait(() => expect(getByText('Unable to change date')).toBeTruthy());
  expect(getByText('Soup')).toBeTruthy();
  expect(getByRole('textbox').value).toBe('101');
  expect(within(getByText('Tomorrow').parentElement).getByRole('checkbox').checked).toBe(false);
  consoleError.mockRestore();
});

test('restores the previous form if rebuilding the loaded activity fails', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  const buildNormally = buildDisplayRows.getMockImplementation();
  buildDisplayRows.mockImplementationOnce(buildNormally).mockRejectedValueOnce(new Error('options unavailable'));
  const fact = {
    activity_key: 'service.meal',
    activity_code: 'service.meal',
    capturedDateSource: mockSource,
    capturedDateExpressions: [mockExpression],
    value_sources: ['date-source', 'room-source', 'today-menu']
  };
  getActivityDetail.mockResolvedValueOnce({
    activityRec: { ...fact, default_object: { requestType: 'meal', foreignKey: '2026.01.02' } },
    rows: ['Choose another day', 'Room number', 'Salad'],
    qualifiers: {}
  });
  const { getByText, getByRole } = render(
    <ThemeProvider theme={createTheme({ palette: { confirm: { light: '#fff' } } })}>
      <MultiObservationFormV3
        fact={fact}
        factName='Meal'
        defaultValue={{ requestType: 'meal', foreignKey: '2026.01.01' }}
        listValues={['Choose another day', 'Room number', 'Soup']}
        qualifiers={{}}
        onClose={jest.fn()}
      />
    </ThemeProvider>
  );
  await wait(() => expect(getByText('Choose another day')).toBeTruthy());
  fireEvent.change(getByRole('textbox'), { target: { value: '101' } });
  fireEvent.blur(getByRole('textbox'));
  fireEvent.click(getByText('Choose another day'));
  await wait(() => expect(getByText('Tomorrow')).toBeTruthy());
  fireEvent.click(within(getByText('Tomorrow').parentElement).getByRole('checkbox'));
  await wait(() => expect(getByText('Unable to change date')).toBeTruthy());
  expect(getByText('Soup')).toBeTruthy();
  expect(getByRole('textbox').value).toBe('101');
  expect(within(getByText('Tomorrow').parentElement).getByRole('checkbox').checked).toBe(false);
  consoleError.mockRestore();
});
