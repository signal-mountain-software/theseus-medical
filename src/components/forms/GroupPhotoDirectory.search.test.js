import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider, createMuiTheme } from '@material-ui/core/styles';
import GroupPhotoDirectory from './GroupPhotoDirectory';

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
const renderDirectory = (members) => render(<ThemeProvider theme={theme}><GroupPhotoDirectory options={{ groupMemberList: members }} /></ThemeProvider>);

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
