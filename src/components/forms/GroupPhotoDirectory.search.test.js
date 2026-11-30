import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider, createMuiTheme } from '@material-ui/core/styles';
import GroupPhotoDirectory from './GroupPhotoDirectory';
import { getPerson } from '../../util/AVAPeople';

jest.mock('../../hooks/useSession', () => {
  const state = { profile: { account_class: 'user' }, session: { client_id: 'client' }, accessList: {} };
  return () => ({ state });
});
jest.mock('../../util/AVAPeople', () => ({
  getImage: () => '',
  getPerson: jest.fn(),
  formatPhone: value => value,
  // Exercised for real (not re-implemented here) so these tests validate the actual wiring into
  // getSearchBlob's filtering, not a duplicate copy of the comparison logic.
  searchDataIncludes: jest.requireActual('../../util/AVAPeople').searchDataIncludes,
}));
jest.mock('../../util/AVAStyles', () => ({ AVAclasses: () => ({}) }));
jest.mock('../../util/AVAUtilities', () => ({
  isEmpty: value => !value || (typeof value === 'object' && !Object.keys(value).length),
  sentenceCase: value => value,
  getObject: () => null,
  lambda: jest.fn(),
  titleCase: value => value
}));
jest.mock('../../util/AVAGroups', () => ({ determineClass: jest.fn(), getRole: jest.fn() }));
jest.mock('../dialogs/PeopleMaintenance', () => () => null);
jest.mock('./MakeMessage', () => () => null);

const theme = createMuiTheme();
const renderDirectory = (members, groupFilters = []) => render(
  <ThemeProvider theme={theme}>
    <GroupPhotoDirectory options={{ groupMemberList: members, groupFilters }} />
  </ThemeProvider>
);

const typeSearch = (text) => fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });

beforeEach(() => {
  jest.clearAllMocks();
});

it('does not ignore a dash in a phone number query', () => {
  const members = [
    { person_id: 'p1', name: { first: 'Jane', last: 'Doe' }, search_data: 'jane doe 14441234567' },
    { person_id: 'p2', name: { first: 'John', last: 'Roe' }, search_data: 'john roe 15559876543' },
  ];
  renderDirectory(members);

  typeSearch('123-4567');
  expect(screen.queryByText('Jane Doe')).not.toBeInTheDocument();
  typeSearch('1234567');
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.queryByText('John Roe')).not.toBeInTheDocument();
});

it('matches a hyphenated last name only when the hyphen is included', () => {
  const members = [
    { person_id: 'p1', name: { first: 'Anthony', last: 'Smith-Shawver' }, search_data: 'anthony smith-shawver' },
    { person_id: 'p2', name: { first: 'Jane', last: 'Doe' }, search_data: 'jane doe' },
  ];
  renderDirectory(members);

  typeSearch('smithshawver');
  expect(screen.queryByText('Anthony Smith-Shawver')).not.toBeInTheDocument();
  typeSearch('smith-shawver');
  expect(screen.getByText('Anthony Smith-Shawver')).toBeInTheDocument();
  expect(screen.queryByText('Jane Doe')).not.toBeInTheDocument();
});

it('filters by the union of selected groups together with text, and restores everyone when cleared', () => {
  const members = [
    { person_id: 'p1', name: { first: 'Jane', last: 'Doe' }, search_data: 'jane doe' },
    { person_id: 'p2', name: { first: 'John', last: 'Roe' }, search_data: 'john roe' },
    { person_id: 'p3', name: { first: 'Joan', last: 'Poe' }, search_data: 'joan poe' },
  ];
  const groups = [
    { groupId: 'residents', groupName: 'Residents', personIds: ['p1', 'p2'] },
    { groupId: 'staff', groupName: 'Staff', personIds: ['p2', 'p3'] },
    { groupId: 'empty', groupName: 'Empty group', personIds: [] },
  ];
  renderDirectory(members, groups);
  const residents = screen.getByRole('checkbox', { name: 'Residents' });
  const staff = screen.getByRole('checkbox', { name: 'Staff' });
  const empty = screen.getByRole('checkbox', { name: 'Empty group' });

  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.getByText('Joan Poe')).toBeInTheDocument();
  fireEvent.click(residents);
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.getByText('John Roe')).toBeInTheDocument();
  expect(screen.queryByText('Joan Poe')).not.toBeInTheDocument();
  fireEvent.click(staff);
  expect(screen.getByText('Joan Poe')).toBeInTheDocument();
  expect(screen.getAllByText('John Roe')).toHaveLength(1);
  typeSearch('jo');
  expect(screen.getByText('John Roe')).toBeInTheDocument();
  expect(screen.getByText('Joan Poe')).toBeInTheDocument();
  expect(screen.queryByText('Jane Doe')).not.toBeInTheDocument();
  fireEvent.click(residents);
  expect(screen.getByText('Joan Poe')).toBeInTheDocument();
  fireEvent.click(staff);
  fireEvent.click(empty);
  expect(screen.queryByText('Joan Poe')).not.toBeInTheDocument();
  fireEvent.click(empty);
  typeSearch('');
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.getByText('Joan Poe')).toBeInTheDocument();
});

it('does not show group filters for a single group', () => {
  renderDirectory([], [{ groupId: 'one', groupName: 'One', personIds: [] }]);
  expect(screen.queryByRole('group', { name: 'Filter by group' })).not.toBeInTheDocument();
});

it('filters group members that are loaded by person ID', async () => {
  getPerson.mockImplementation(async id => ({
    person_id: id,
    name: { first: id === 'p1' ? 'Jane' : 'John', last: 'Doe' },
  }));
  renderDirectory(['p1', 'p2'], [
    { groupId: 'residents', groupName: 'Residents', personIds: ['p1'] },
    { groupId: 'staff', groupName: 'Staff', personIds: ['p2'] },
  ]);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Residents' }));
  expect(await screen.findByText('Jane Doe')).toBeInTheDocument();
  expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Residents' }));
  expect(await screen.findByText('John Doe')).toBeInTheDocument();
});
