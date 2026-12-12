import React from 'react';
import { fireEvent, render, screen, wait } from '@testing-library/react';
import MenuActivityField from './MenuActivityField';
import { dbClient } from '../../util/AVAUtilities';

jest.mock('../../util/AVAUtilities', () => ({
  dbClient: { query: jest.fn(), get: jest.fn() },
  cl: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  document.createRange = () => ({ setStart: () => {}, setEnd: () => {}, commonAncestorContainer: document.body });
});

it('lists eligible activities from all pages for the current client', async () => {
  dbClient.query.mockImplementation(({ ExclusiveStartKey }) => ({ promise: async () => ExclusiveStartKey
    ? { Items: [
      { client_id: 'client', activity_code: 'b', name: 'Multi', type: 'multi_observation_future' },
      { client_id: 'other', activity_code: 'other', type: 'observation_form' },
    ] }
    : { Items: [
      { client_id: 'client', activity_code: 'a', name: 'Observation', type: 'observation_form' },
      { client_id: 'client', activity_code: 'calendar', type: 'show_calendar' },
    ], LastEvaluatedKey: { client_id: 'client', activity_code: 'a' } } }));
  const onChange = jest.fn();
  render(<MenuActivityField clientId='client' value='' onChange={onChange} />);
  await wait(() => expect(dbClient.query).toHaveBeenCalledTimes(2));
  fireEvent.mouseDown(screen.getByLabelText('Activity'));
  expect(await screen.findByText('Observation (a)')).toBeInTheDocument();
  expect(screen.getByText('Multi (b)')).toBeInTheDocument();
  expect(screen.queryByText(/calendar/)).toBeNull();
  expect(screen.queryByText(/other/)).toBeNull();
  fireEvent.click(screen.getByText('Multi (b)'));
  expect(onChange).toHaveBeenCalledWith('b');
});

it('preserves an existing unavailable code and reports lookup errors with retry', async () => {
  dbClient.query.mockImplementationOnce(() => ({ promise: async () => { throw new Error('offline'); } }))
    .mockImplementation(() => ({ promise: async () => ({ Items: [] }) }));
  render(<MenuActivityField clientId='client' value='legacy' onChange={jest.fn()} />);
  expect(await screen.findByText('Unable to load Activities. Please retry.')).toBeInTheDocument();
  expect(screen.getByLabelText('Activity')).toHaveValue('legacy (not in eligible list)');
  fireEvent.click(screen.getByText('Retry'));
  await wait(() => expect(dbClient.query).toHaveBeenCalledTimes(2));
  await wait(() => expect(screen.queryByText('Unable to load Activities. Please retry.')).toBeNull());
});
