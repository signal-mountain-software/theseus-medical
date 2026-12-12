import React from 'react';
import { fireEvent, render, screen, wait } from '@testing-library/react';
import { ThemeProvider, createMuiTheme } from '@material-ui/core/styles';
import GroupPhotoDirectory from './GroupPhotoDirectory';
import { lambda, resolveData } from '../../util/AVAUtilities';

const mockState = { profile: { account_class: 'user' }, session: { client_id: 'client' }, accessList: {} };

jest.mock('../../hooks/useSession', () => () => ({ state: mockState }));
jest.mock('../../util/AVAPeople', () => ({
  getImage: () => 'portrait.jpg',
  getPerson: jest.fn(),
  formatPhone: value => value,
  searchDataIncludes: () => true,
}));
jest.mock('../../util/AVAStyles', () => ({ AVAclasses: () => ({}) }));
jest.mock('../../util/AVAUtilities', () => ({
  isEmpty: value => !value || (typeof value === 'object' && !Object.keys(value).length),
  sentenceCase: value => value,
  getObject: () => null,
  lambda: { invoke: jest.fn() },
  titleCase: value => value,
  resolveData: jest.fn(),
}));
jest.mock('../../util/AVAGroups', () => ({ determineClass: jest.fn(), getRole: jest.fn() }));
jest.mock('../dialogs/PeopleMaintenance', () => () => null);
jest.mock('./MakeMessage', () => () => null);

const theme = createMuiTheme();
const person = {
  person_id: 'p1',
  name: { first: 'Jane', last: 'Doe' },
  role_or_title: 'Old title',
  messaging: { sms: '1111111111' },
};
const fieldList = [
  { value: 'name', label: 'Name' },
  { value: 'cell_phone', label: 'Cell' },
  { value: 'home_phone', label: 'Home' },
  { value: 'work_phone', label: 'Work' },
  { value: 'email', label: 'Email' },
  { value: 'job', label: 'Job' },
  { value: 'empty', label: 'Empty' },
];
const values = {
  name: 'Jane Doe', cell_phone: '(555) 123-4567', home_phone: '555-222-3333',
  work_phone: '555-444-5555', email: 'jane@example.com', job: 'Nurse', empty: '',
};
const directory = (members = [person], options = {}) => (
  <ThemeProvider theme={theme}>
    <GroupPhotoDirectory options={{ pClient: 'client', groupMemberList: members, ...options }} />
  </ThemeProvider>
);

beforeEach(() => {
  mockState.session = { client_id: 'client' };
  jest.resetAllMocks();
  lambda.invoke.mockReturnValue({ promise: () => Promise.resolve({ Payload: '{"status":200}' }) });
  resolveData.mockImplementation(async (client, id, fields) => fields.map(field => ({
    formatted: values[field], meta: { field_id: field, status: 'resolved_from_path' }
  })));
});

it('passes the current field configuration and no-contact setting to print', async () => {
  mockState.session.directory_format = { field_list: fieldList };
  render(directory([person], { hideContactInfo: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  const body = JSON.parse(lambda.invoke.mock.calls[0][0].Payload).body;
  expect(body.directory_format.field_list).toEqual(fieldList);
  expect(body.hideContactInfo).toBe(true);
  expect(await screen.findByText('Directory Print Submitted')).toBeInTheDocument();
});

it('reports a print Lambda error rather than showing success', async () => {
  lambda.invoke.mockReturnValue({ promise: () => Promise.resolve({
    FunctionError: 'Unhandled', Payload: JSON.stringify({ errorMessage: 'Dictionary lookup failed' }),
  }) });
  render(directory());
  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  expect(await screen.findByText(/Dictionary lookup failed/)).toBeInTheDocument();
  expect(screen.queryByText('Directory Print Submitted')).not.toBeInTheDocument();
});

it('keeps name and title and replaces other text with ordered resolved fields and contact links', async () => {
  mockState.session.directory_format = { field_list: fieldList };
  const { container } = render(directory());
  expect(screen.getByAltText('Jane Doe')).toBeInTheDocument();
  expect(await screen.findByText('Name: Jane Doe')).toBeInTheDocument();
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.getByText('Old title')).toBeInTheDocument();
  expect(screen.queryByText('Cell: 1111111111')).not.toBeInTheDocument();
  expect(screen.queryByText(/Empty:/)).not.toBeInTheDocument();
  expect(screen.getByText('Job: Nurse')).toBeInTheDocument();
  expect(screen.getByText('Cell: (555) 123-4567').closest('a')).toHaveAttribute('href', 'tel:5551234567');
  expect(screen.getByText('Home: 555-222-3333').closest('a')).toHaveAttribute('href', 'tel:5552223333');
  expect(screen.getByText('Work: 555-444-5555').closest('a')).toHaveAttribute('href', 'tel:5554445555');
  expect(screen.getByText('Email: jane@example.com').closest('a')).toHaveAttribute('href', 'mailto:jane@example.com');
  expect(screen.getByText('Cell: (555) 123-4567').closest('a').querySelector('svg')).toBeTruthy();
  expect(screen.getByText('Home: 555-222-3333').closest('a').querySelector('svg')).toBeTruthy();
  expect(screen.getByText('Email: jane@example.com').closest('a').querySelector('svg')).toBeTruthy();
  expect(screen.getByText('Work: 555-444-5555').closest('a').querySelector('svg')).toBeNull();
  const card = screen.getByText('Name: Jane Doe').closest('.MuiPaper-root');
  expect(card.textContent).toBe('Jane DoeOld titleName: Jane DoeCell: (555) 123-4567Home: 555-222-3333Work: 555-444-5555Email: jane@example.comJob: Nurse');
  expect(container.querySelector('img')).toHaveAttribute('src', 'portrait.jpg');
  expect(resolveData).toHaveBeenCalledWith('client', 'p1', fieldList.map(field => field.value), expect.objectContaining({
    address_lookup: false, resolve_address: false, persist_resolved_address: false,
  }));
});

it.each([
  ['directory-wide', person, { hideContactInfo: true }],
  ['person-specific', { ...person, directory_option: 'no_contact' }, {}],
])('suppresses only identified contact fields for %s no-contact settings', async (description, member, options) => {
  mockState.session.directory_format = { field_list: fieldList };
  render(directory([member], options));
  expect(await screen.findByText('Job: Nurse')).toBeInTheDocument();
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.getByText('Old title')).toBeInTheDocument();
  expect(screen.getByText('Name: Jane Doe')).toBeInTheDocument();
  expect(screen.queryByText(/Cell:/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Home:/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Work:/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Email:/)).not.toBeInTheDocument();
});

it('uses legacy cards when no list is configured, and keeps name and title for an empty list', async () => {
  const view = render(directory());
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.getByText('Old title')).toBeInTheDocument();
  expect(resolveData).not.toHaveBeenCalled();
  mockState.session.directory_format = { field_list: [] };
  view.rerender(directory());
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.getByText('Old title')).toBeInTheDocument();
  expect(screen.getByAltText('Jane Doe')).toBeInTheDocument();
  expect(resolveData).not.toHaveBeenCalled();
});

it('discards stale results when the configured list changes', async () => {
  let finishOld;
  resolveData.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
  mockState.session.directory_format = { field_list: [{ value: 'name', label: 'Old' }] };
  const view = render(directory());
  mockState.session.directory_format = { field_list: [{ value: 'job', label: 'New' }] };
  view.rerender(directory());
  expect(await screen.findByText('New: Nurse')).toBeInTheDocument();
  finishOld([{ formatted: 'Jane Doe' }]);
  await wait(() => expect(screen.queryByText('Old: Jane Doe')).not.toBeInTheDocument());
});

it('re-resolves updated person records and preserves false and zero values', async () => {
  mockState.session.directory_format = { field_list: [
    { value: 'flag', label: 'Flag' }, { value: 'count', label: 'Count' },
  ] };
  resolveData.mockResolvedValueOnce([{ formatted: false }, { formatted: 0 }]);
  resolveData.mockResolvedValueOnce([{ formatted: true }, { formatted: 2 }]);
  const view = render(directory());
  expect(await screen.findByText('Flag: no')).toBeInTheDocument();
  expect(screen.getByText('Count: 0')).toBeInTheDocument();
  view.rerender(directory([{ ...person, role_or_title: 'Updated title' }]));
  expect(await screen.findByText('Flag: yes')).toBeInTheDocument();
  expect(screen.getByText('Count: 2')).toBeInTheDocument();
  expect(screen.getByText('Updated title')).toBeInTheDocument();
});

it('reports invalid configuration and missing dictionary fields', async () => {
  mockState.session.directory_format = { field_list: [{ value: 'name' }] };
  const view = render(directory());
  expect(await screen.findByText(/field_list must be an array/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  mockState.session.directory_format = { field_list: [
    { value: 'missing', label: 'Missing' }, { value: 'job', label: 'Job' },
  ] };
  resolveData.mockResolvedValue([
    { meta: { field_id: 'missing', status: 'dictionary_not_found' } },
    { formatted: 'Nurse' },
  ]);
  view.rerender(directory());
  expect(await screen.findByText('Data Dictionary field "missing" was not found.')).toBeInTheDocument();
  expect(screen.getByText('Job: Nurse')).toBeInTheDocument();
});
