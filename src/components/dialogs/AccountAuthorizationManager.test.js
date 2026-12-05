import React from 'react';
import { fireEvent, render, screen, wait, within } from '@testing-library/react';
import AccountAuthorizationManager from './AccountAuthorizationManager';
import useSession from '../../hooks/useSession';
import { dbClient } from '../../util/AVAUtilities';
import { getGroupAccess, getGroupHierarchy, addMember, removeMember } from '../../util/AVAGroups';
import { SET_SESSION } from '../../contexts/Session/actions';

jest.mock('../../hooks/useSession', () => jest.fn());
jest.mock('../../util/AVAUtilities', () => ({
  dbClient: { get: jest.fn(), query: jest.fn(), put: jest.fn(), update: jest.fn(), transactWrite: jest.fn() },
  uuid: jest.fn(() => 'unique-id'),
  deepCopy: value => JSON.parse(JSON.stringify(value)),
  isMobile: () => false
}));
jest.mock('../../util/AVAGroups', () => ({
  getGroupAccess: jest.fn(), getGroupHierarchy: jest.fn(),
  expandGroupIdsWithAncestors: jest.requireActual('../../util/AVAGroups').expandGroupIdsWithAncestors,
  addMember: jest.fn(), removeMember: jest.fn()
}));
jest.mock('./FormBuilder', () => ({ onClose }) => (
  <div>
    <button onClick={() => onClose(true, { form_id: 'created-form', form_name: 'Created Form' })}>Save New Form</button>
    <button onClick={() => onClose(false)}>Cancel New Form</button>
  </div>
));
jest.mock('../forms/AVAConfirm', () => ({ onConfirm, onCancel, confirmText, cancelText }) => (
  <div><button onClick={onConfirm}>{confirmText}</button><button onClick={onCancel}>{cancelText}</button></div>
));

let accounts;
let codes;
let dispatch;

const groupRecords = [
  { group_id: 'g1', name: 'Group One' },
  { group_id: 'g2', name: 'Group Two' },
  { group_id: 'secret', name: 'Private Group' }
];
const formRecords = [
  { form_id: 'form1', form_name: 'Active Form', active: true },
  { form_id: 'inactive', form_name: 'Inactive Form', active: false }
];

beforeEach(() => {
  jest.clearAllMocks();
  accounts = [
    { account_type: 'a1', account_description: 'Resident', person_type: 'core', default_groups: ['g1'], form_id: 'form1', family_role: 'none' },
    { account_type: 'a2', account_description: 'Staff', person_type: 'staff', default_groups: ['g2'], form_id: 'form1', family_role: 'none' }
  ];
  codes = [];
  dispatch = jest.fn();
  useSession.mockReturnValue({
    state: { session: { client_id: 'client', user_id: 'user' }, user: { person_id: 'user' } },
    dispatch
  });
  dbClient.get.mockImplementation(request => ({ promise: async () => {
    if (request.TableName === 'Customizations') {
      return { Item: { customization_value: accounts } };
    }
    if (request.TableName === 'Forms') {
      return { Item: { client_id: 'client', form_id: 'created-form', form_name: 'Created Form', active: true } };
    }
    if (request.TableName === 'PreAuthorization') {
      return { Item: codes.find(code => code.preauth_key === request.Key.preauth_key) };
    }
    return {};
  } }));
  dbClient.query.mockImplementation(request => ({ promise: async () => {
    if (request.TableName === 'Groups') {
      return request.ExclusiveStartKey
        ? { Items: groupRecords.slice(2) }
        : { Items: groupRecords.slice(0, 2), LastEvaluatedKey: { client_id: 'client', group_id: 'g2' } };
    }
    if (request.TableName === 'Forms') { return { Items: formRecords }; }
    if (request.TableName === 'PreAuthorization') { return { Items: codes }; }
    throw new Error(`Unexpected table ${request.TableName}`);
  } }));
  dbClient.put.mockImplementation(() => ({ promise: async () => ({}) }));
  dbClient.update.mockImplementation(() => ({ promise: async () => ({}) }));
  dbClient.transactWrite.mockImplementation(() => ({ promise: async () => ({}) }));
  getGroupAccess.mockResolvedValue([{
    g1: { is_accessible: true }, g2: { is_accessible: true }
  }, { secret: { is_accessible: false } }]);
  getGroupHierarchy.mockImplementation(async (client, options) => ({
    hierarchy: options.groupRecords.map(group => ({
      id: group.group_id, name: group.name, belongs_to: group.belongs_to || '__TOP__', level: 0, selectable: true
    }))
  }));
});

async function openManager() {
  const view = render(<AccountAuthorizationManager onClose={jest.fn()} />);
  await screen.findByText('New Authorization Code');
  return view;
}

function formSelector() {
  return screen.getAllByLabelText('Form').find(element => element.getAttribute('role') === 'button');
}

function choose(label, option) {
  const field = label === 'Form' ? formSelector() : screen.getByLabelText(label);
  fireEvent.mouseDown(field);
  fireEvent.click(screen.getByRole('option', { name: option }));
}

it('creates an account type with accessible groups, an active form, and session refresh', async () => {
  await openManager();
  expect(getGroupAccess).toHaveBeenCalledWith('client', 'user', { groupRecords });
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.click(screen.getByText('New Account Type'));
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'New Residents' } });
  choose('Person Type', 'Core Member');
  fireEvent.click(screen.getByLabelText('Group One'));
  expect(screen.queryByLabelText('Private Group')).toBeNull();
  fireEvent.mouseDown(screen.getByLabelText('Form'));
  expect(screen.queryByRole('option', { name: 'Inactive Form' })).toBeNull();
  fireEvent.click(screen.getByRole('option', { name: 'Active Form' }));
  fireEvent.click(screen.getByText('Save Account Type'));
  await screen.findByText('Account type saved.');
  const request = dbClient.update.mock.calls[0][0];
  expect(request).toMatchObject({
    TableName: 'Customizations',
    Key: { client_id: 'client', custom_key: 'new_account_form' },
    ConditionExpression: '#value = :previous'
  });
  expect(request.ExpressionAttributeValues[':previous']).toEqual(accounts);
  expect(request.ExpressionAttributeValues[':value'][2]).toEqual({
    account_type: 'account_unique-id', account_description: 'New Residents', capture_header: 'New Residents',
    person_type: 'core', default_groups: ['g1'], form_id: 'form1', family_role: 'none', restrict_to_admin: false
  });
  expect(dispatch).toHaveBeenCalledWith({
    type: SET_SESSION,
    payload: expect.objectContaining({ client_id: 'client', new_account_form: request.ExpressionAttributeValues[':value'] })
  });
});

it('preserves unmanaged account properties and reports concurrent changes', async () => {
  accounts[0].custom_property = { retained: true };
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.click(screen.getByLabelText('Edit Resident'));
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Renamed' } });
  dbClient.update.mockImplementation(() => ({ promise: async () => {
    const error = new Error('conflict');
    error.code = 'ConditionalCheckFailedException';
    throw error;
  } }));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  fireEvent.click(screen.getByText('Save Account Type'));
  await screen.findByText(/Account types changed elsewhere/);
  const request = dbClient.update.mock.calls[0][0];
  expect(request.ExpressionAttributeValues[':value'][0]).toMatchObject({
    account_type: 'a1', account_description: 'Renamed', capture_header: 'Renamed',
    custom_property: { retained: true }
  });
  expect(screen.getByLabelText('Description')).toHaveValue('Renamed');
  expect(dispatch).not.toHaveBeenCalled();
});

it('selects leaves and maintains their ancestors without changing person memberships', async () => {
  accounts[0].default_groups = ['leaf1', 'secret'];
  const tree = [
    { group_id: 'root', name: 'Root', belongs_to: '__TOP__' },
    { group_id: 'branch', name: 'Branch', belongs_to: 'root' },
    { group_id: 'leaf1', name: 'Leaf One', belongs_to: 'branch' },
    { group_id: 'leaf2', name: 'Leaf Two', belongs_to: 'branch' },
    { group_id: 'other', name: 'Other Branch', belongs_to: 'root' },
    { group_id: 'hidden', name: 'Hidden', belongs_to: 'other' }
  ];
  const query = dbClient.query.getMockImplementation();
  dbClient.query.mockImplementation(request => request.TableName === 'Groups'
    ? { promise: async () => ({ Items: tree }) } : query(request));
  getGroupAccess.mockResolvedValue([{
    branch: { is_accessible: true }, leaf1: { is_accessible: true },
    leaf2: { is_accessible: true }, other: { is_accessible: true }
  }, { root: { is_accessible: false }, hidden: { is_accessible: false } }]);
  getGroupHierarchy.mockResolvedValue({ hierarchy: [
    { id: '__TOP__', name: 'Client', level: 0, selectable: false },
    { id: 'root', name: 'root (not accessible)', belongs_to: '__TOP__', level: 1, selectable: false },
    { id: 'branch', name: 'Branch', belongs_to: 'root', level: 2, selectable: false },
    { id: 'leaf1', name: 'Leaf One', belongs_to: 'branch', level: 3, selectable: true },
    { id: 'leaf2', name: 'Leaf Two', belongs_to: 'branch', level: 3, selectable: true },
    { id: 'other', name: 'Other Branch', belongs_to: 'root', level: 2, selectable: true }
  ] });
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.click(screen.getByLabelText('Edit Resident'));
  expect(screen.getByText('Selected Groups')).toBeInTheDocument();
  expect(screen.getByText('Leaf One')).toHaveStyle('font-weight: bold');
  expect(screen.getByText('secret (not accessible)')).toBeInTheDocument();
  expect(screen.queryByLabelText('Leaf One')).toBeNull();
  fireEvent.click(screen.getByLabelText('Expand root (not accessible)'));
  expect(screen.queryByLabelText('Branch')).toBeNull();
  expect(screen.queryByLabelText('Other Branch')).toBeNull();
  fireEvent.click(screen.getByLabelText('Expand Branch'));
  expect(screen.getByLabelText('Leaf One')).toBeChecked();
  fireEvent.click(screen.getByLabelText('Leaf Two'));
  fireEvent.click(screen.getByLabelText('Leaf One'));
  expect(screen.getAllByText('Branch')[0]).toHaveStyle('font-weight: bold');
  fireEvent.click(screen.getByLabelText('Leaf Two'));
  expect(screen.getAllByText('Branch')).toHaveLength(1);
  fireEvent.click(screen.getByLabelText('Leaf Two'));
  expect(addMember).not.toHaveBeenCalled();
  expect(removeMember).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Save Account Type'));
  await screen.findByText('Account type saved.');
  expect(dbClient.update.mock.calls[0][0].ExpressionAttributeValues[':value'][0].default_groups)
    .toEqual(['secret', 'leaf2', 'branch', 'root']);
  const loadedGroups = getGroupHierarchy.mock.calls[0][1].groupRecords;
  expect(loadedGroups.map(group => group.group_id)).toEqual(['root', 'branch', 'leaf1', 'leaf2', 'other']);
  expect(loadedGroups[0].name).toBe('root (not accessible)');
});

it('creates the customization when it does not yet exist', async () => {
  dbClient.get.mockImplementation(request => ({ promise: async () => {
    if (request.TableName === 'Customizations') { return {}; }
    return { Item: { form_id: 'created-form', active: true } };
  } }));
  render(<AccountAuthorizationManager onClose={jest.fn()} />);
  fireEvent.click(await screen.findByText('New Authorization Code'));
  await screen.findByText('No account types configured.');
  fireEvent.click(screen.getByText('New Account Type'));
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'New' } });
  choose('Person Type', 'Core Member');
  fireEvent.click(screen.getByLabelText('Group One'));
  choose('Form', 'Active Form');
  fireEvent.click(screen.getByText('Save Account Type'));
  await screen.findByText('Account type saved.');
  expect(dbClient.update.mock.calls[0][0].ConditionExpression).toBe('attribute_not_exists(#value)');
});

it('creates a multiple-type code with the default policy and no policy prompt', async () => {
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.change(screen.getByLabelText('Authorization Code'), { target: { value: ' Invite-2026 ' } });
  expect(screen.queryByLabelText('One-time use')).toBeNull();
  fireEvent.click(screen.getByLabelText('Resident'));
  fireEvent.click(screen.getByLabelText('Staff'));
  expect(screen.queryByLabelText('Multiple Account Types')).toBeNull();
  fireEvent.click(screen.getByText('Save Authorization Code'));
  const notice = await screen.findByText('Authorization code saved.');
  const codeColumn = screen.getByRole('region', { name: 'Authorization codes' });
  const codeList = screen.getByRole('list', { name: 'Authorization code list' });
  const accountColumn = screen.getByRole('region', { name: 'Account types' });
  const accountList = screen.getByRole('region', { name: 'Account type selections' });
  expect(notice.closest('.MuiDialogContent-root')).toBeNull();
  expect(codeColumn.contains(accountColumn)).toBe(false);
  expect(accountColumn.contains(accountList)).toBe(true);
  expect(codeList.contains(screen.getByText('Authorization Codes'))).toBe(false);
  expect(codeColumn.contains(codeList)).toBe(true);
  expect(getComputedStyle(codeColumn).overflowY).toBe('hidden');
  expect(getComputedStyle(codeList).overflowY).toBe('auto');
  expect(getComputedStyle(accountColumn).overflowY).toBe('auto');
  expect(getComputedStyle(accountList).overflowY).toBe('auto');
  expect(getComputedStyle(accountColumn).display).toBe('flex');
  expect(getComputedStyle(accountList).flex).toBe('1 0 120px');
  expect(dbClient.put).toHaveBeenCalledWith({
    TableName: 'PreAuthorization',
    ConditionExpression: 'attribute_not_exists(preauth_key)',
    Item: {
      client_id: 'client', preauth_key: 'invite-2026', one_time_use: false,
      preauth_data: { account_type: ['a1', 'a2'], multiples: 'prohibited' },
      used_at: expect.any(String), used_by: []
    }
  });
  expect(Date.parse(dbClient.put.mock.calls[0][0].Item.used_at)).not.toBeNaN();
});

it('stores a single account type as a string and rejects case-insensitive duplicate codes', async () => {
  codes = [{ client_id: 'client', preauth_key: 'Existing', preauth_data: { account_type: 'a1' } }];
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.change(screen.getByLabelText('Authorization Code'), { target: { value: 'existing' } });
  fireEvent.click(screen.getByLabelText('Resident'));
  fireEvent.click(screen.getByText('Save Authorization Code'));
  await screen.findByText('That authorization code already exists for this client.');
  expect(dbClient.put).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Authorization Code'), { target: { value: 'new-code' } });
  fireEvent.click(screen.getByText('Save Authorization Code'));
  await screen.findByText('Authorization code saved.');
  expect(dbClient.put.mock.calls[0][0].Item.preauth_data).toEqual({ account_type: 'a1', multiples: 'prohibited' });
});

it('explains unavailable account types and permits saving after they are unchecked', async () => {
  codes = [{
    client_id: 'client', preauth_key: 'old', preauth_data: { account_type: ['a1', 'missing'] }
  }];
  await openManager();
  fireEvent.click(screen.getByText('old'));
  fireEvent.change(screen.getByLabelText('Authorization Code'), { target: { value: 'new' } });
  fireEvent.click(screen.getByText('Save Authorization Code'));
  fireEvent.click(screen.getByText('Change Code'));
  await screen.findByText('A selected account type is no longer available. Uncheck it before saving.');
  expect(dbClient.transactWrite).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('missing (not available)'));
  fireEvent.click(screen.getByText('Save Authorization Code'));
  fireEvent.click(screen.getByText('Change Code'));
  await screen.findByText('Authorization code saved.');
  expect(dbClient.transactWrite).toHaveBeenCalledTimes(1);
});

it('edits authorization settings without overwriting usage or other preauthorization data', async () => {
  codes = [{
    client_id: 'client', preauth_key: 'code', one_time_use: true,
    used_by: ['already-used'], used_at: '2026-01-01T00:00:00.000Z',
    preauth_data: { account_type: 'a1', extra: 'preserve' }, no_new_accounts: true
  }];
  await openManager();
  fireEvent.click(screen.getByText('code'));
  fireEvent.click(screen.getByLabelText('Resident'));
  fireEvent.click(screen.getByLabelText('Staff'));
  fireEvent.click(screen.getByText('Save Authorization Code'));
  await screen.findByText('Authorization code saved.');
  const request = dbClient.update.mock.calls[0][0];
  expect(request).toMatchObject({
    TableName: 'PreAuthorization',
    Key: { client_id: 'client', preauth_key: 'code' },
    UpdateExpression: 'SET #data = :data',
    ExpressionAttributeValues: {
      ':data': { account_type: 'a2', extra: 'preserve', multiples: 'prohibited' },
      ':oldData': { account_type: 'a1', extra: 'preserve' }
    }
  });
  expect(request.UpdateExpression).not.toMatch(/used_by|used_at|one_time_use|oneTime/);
});

it.each([
  ['optional', 'optional'],
  ['required', 'required'],
  ['prohibited', 'prohibited'],
  [null, 'prohibited'],
  ['', 'prohibited']
])('preserves or defaults the existing multiples value %p when selecting one type', async (value, expected) => {
  codes = [{
    client_id: 'client', preauth_key: 'code',
    preauth_data: { account_type: ['a1', 'a2'], multiples: value }
  }];
  await openManager();
  fireEvent.click(screen.getByText('code'));
  fireEvent.click(screen.getByLabelText('Staff'));
  fireEvent.click(screen.getByText('Save Authorization Code'));
  await screen.findByText('Authorization code saved.');
  expect(dbClient.update.mock.calls[0][0].ExpressionAttributeValues[':data']).toEqual({
    account_type: 'a1', multiples: expected
  });
});

it('renames a code atomically after confirmation, preserving the latest usage and other fields', async () => {
  codes = [{
    client_id: 'client', preauth_key: 'old-code', one_time_use: false,
    used_by: [], used_at: '2026-01-01', preauth_data: { account_type: 'a1' }, extra: 'preserve'
  }];
  await openManager();
  fireEvent.click(screen.getByText('old-code'));
  codes = [{ ...codes[0], used_by: ['recent-user'], one_time_use: true }];
  fireEvent.change(screen.getByLabelText('Authorization Code'), { target: { value: ' New-Code ' } });
  expect(screen.getByText(/Changing the code invalidates/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Save Authorization Code'));
  expect(dbClient.transactWrite).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Change Code'));
  await screen.findByText('Authorization code saved.');
  const [remove, create] = dbClient.transactWrite.mock.calls[0][0].TransactItems;
  expect(remove.Delete.Key.preauth_key).toBe('old-code');
  const usedByToken = Object.keys(remove.Delete.ExpressionAttributeNames)
    .find(token => remove.Delete.ExpressionAttributeNames[token] === 'used_by');
  const index = usedByToken.replace('#field', '');
  expect(remove.Delete.ConditionExpression).toContain(`${usedByToken} = :field${index}`);
  expect(remove.Delete.ExpressionAttributeValues[`:field${index}`]).toEqual(['recent-user']);
  expect(create.Put).toMatchObject({
    ConditionExpression: 'attribute_not_exists(preauth_key)',
    Item: { preauth_key: 'new-code', used_by: ['recent-user'], used_at: '2026-01-01', one_time_use: true, extra: 'preserve' }
  });
  expect(screen.getByText('new-code')).toBeInTheDocument();
  expect(screen.queryByText('old-code')).toBeNull();
});

it('rejects a rename to an existing code and retains the draft after transaction failure', async () => {
  codes = [
    { client_id: 'client', preauth_key: 'old', preauth_data: { account_type: 'a1' } },
    { client_id: 'client', preauth_key: 'Taken', preauth_data: { account_type: 'a1' } }
  ];
  await openManager();
  fireEvent.click(screen.getByText('old'));
  fireEvent.change(screen.getByLabelText('Authorization Code'), { target: { value: 'taken' } });
  fireEvent.click(screen.getByText('Save Authorization Code'));
  fireEvent.click(screen.getByText('Change Code'));
  await screen.findByText('That authorization code already exists for this client.');
  expect(dbClient.transactWrite).not.toHaveBeenCalled();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  dbClient.transactWrite.mockImplementation(() => ({ promise: async () => { throw new Error('transaction cancelled'); } }));
  fireEvent.change(screen.getByLabelText('Authorization Code'), { target: { value: 'new' } });
  fireEvent.click(screen.getByText('Save Authorization Code'));
  fireEvent.click(screen.getByText('Change Code'));
  await screen.findByText(/Unable to save authorization code: transaction cancelled/);
  expect(screen.getByLabelText('Authorization Code')).toHaveValue('new');
  expect(screen.getByText('old')).toBeInTheDocument();
});

it('uses a newly saved form after verifying it exists and is active', async () => {
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.click(screen.getByText('New Account Type'));
  expect(screen.getByText('Choose a form to be used when creating an account with this account type.')).toBeInTheDocument();
  expect(screen.queryByText('Create Form')).toBeNull();
  choose('Form', 'Create a new Form');
  fireEvent.click(screen.getByText('Save New Form'));
  await wait(() => expect(dbClient.get).toHaveBeenCalledWith({
    TableName: 'Forms', Key: { client_id: 'client', form_id: 'created-form' }, ConsistentRead: true
  }));
  await wait(() => expect(screen.getByLabelText('Form')).toHaveTextContent('Created Form'));
});

it('does not select a newly created form if it was not saved as active', async () => {
  const originalGet = dbClient.get.getMockImplementation();
  dbClient.get.mockImplementation(request => request.TableName === 'Forms'
    ? { promise: async () => ({ Item: { form_id: 'created-form', active: false } }) }
    : originalGet(request));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.click(screen.getByText('New Account Type'));
  choose('Form', 'Active Form');
  choose('Form', 'Create a new Form');
  fireEvent.click(screen.getByText('Save New Form'));
  await screen.findByText(/The new form was not saved as an active form/);
  expect(formSelector()).toHaveTextContent('Active Form');
});

it('keeps the existing form selection when form creation is canceled', async () => {
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.click(screen.getByLabelText('Edit Resident'));
  expect(formSelector()).toHaveTextContent('Active Form');
  choose('Form', 'Create a new Form');
  fireEvent.click(screen.getByText('Cancel New Form'));
  expect(formSelector()).toHaveTextContent('Active Form');
  expect(dbClient.get).not.toHaveBeenCalledWith(expect.objectContaining({ TableName: 'Forms' }));
});

it('distinguishes the create option from an existing form with the same reserved-looking ID', async () => {
  const query = dbClient.query.getMockImplementation();
  dbClient.query.mockImplementation(request => request.TableName === 'Forms'
    ? { promise: async () => ({ Items: [{ form_id: '__create_new_form__', form_name: 'Existing Form' }] }) }
    : query(request));
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.click(screen.getByText('New Account Type'));
  choose('Form', 'Existing Form');
  expect(formSelector()).toHaveTextContent('Existing Form');
  expect(screen.queryByText('Save New Form')).toBeNull();
  choose('Form', 'Create a new Form');
  expect(screen.getByText('Save New Form')).toBeInTheDocument();
});

it('blocks editing after a load failure and allows exit to retry', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  dbClient.query.mockImplementation(() => ({ promise: async () => { throw new Error('offline'); } }));
  const onClose = jest.fn();
  render(<AccountAuthorizationManager onClose={onClose} />);
  await screen.findByText(/Unable to load settings: offline.*Exit and reopen/);
  expect(screen.queryByText('New Account Type')).toBeNull();
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Exit'));
  expect(onClose).toHaveBeenCalled();
});

it('selects a code, shows all account types, and protects changes when switching codes', async () => {
  codes = [
    { client_id: 'client', preauth_key: 'first', preauth_data: { account_type: 'a1' } },
    { client_id: 'client', preauth_key: 'second', preauth_data: { account_type: 'a2' } }
  ];
  await openManager();
  expect(screen.getByText('Exit')).toBeInTheDocument();
  expect(screen.queryByText('Cancel')).toBeNull();
  expect(screen.queryByText('Reload')).toBeNull();
  expect(screen.getByText('New Authorization Code').closest('.MuiDialogActions-root')).not.toBeNull();
  expect(screen.queryByText('New Account Type')).toBeNull();
  expect(screen.queryByText('Save Authorization Code')).toBeNull();
  expect(screen.queryByText('Account Types')).toBeNull();
  expect(screen.queryByLabelText('Resident')).toBeNull();
  fireEvent.click(screen.getByText('first'));
  expect(screen.queryByText('Exit')).toBeNull();
  expect(screen.getByText('Cancel')).toBeInTheDocument();
  expect(screen.getByText('Account Types')).toBeInTheDocument();
  expect(screen.getByText('New Account Type').closest('.MuiDialogActions-root')).not.toBeNull();
  expect(screen.getByText('Save Authorization Code').closest('.MuiDialogActions-root')).not.toBeNull();
  expect(screen.getByLabelText('Resident')).toBeChecked();
  expect(screen.getByLabelText('Staff')).not.toBeChecked();
  fireEvent.click(screen.getByLabelText('Staff'));
  fireEvent.click(screen.getByText('second'));
  fireEvent.click(screen.getByText('Keep Editing'));
  expect(screen.getByLabelText('Authorization Code')).toHaveValue('first');
  fireEvent.click(screen.getByText('second'));
  fireEvent.click(screen.getByText('Discard'));
  expect(screen.getByLabelText('Authorization Code')).toHaveValue('second');
  expect(screen.getByLabelText('Resident')).not.toBeChecked();
  expect(screen.getByLabelText('Staff')).toBeChecked();
  fireEvent.click(screen.getByText('New Authorization Code'));
  expect(screen.getByLabelText('Resident')).not.toBeChecked();
  expect(screen.getByLabelText('Staff')).not.toBeChecked();
  fireEvent.click(screen.getByText('Cancel'));
  expect(screen.queryByText('Account Types')).toBeNull();
  expect(screen.getByText('Exit')).toBeInTheDocument();
  expect(screen.queryByText('Cancel')).toBeNull();
});

it('keeps the code draft while creating or editing an account type in a dialog', async () => {
  await openManager();
  fireEvent.click(screen.getByText('New Authorization Code'));
  fireEvent.change(screen.getByLabelText('Authorization Code'), { target: { value: 'draft-code' } });
  fireEvent.click(screen.getByLabelText('Resident'));
  fireEvent.click(screen.getByText('New Account Type'));
  expect(screen.getByRole('dialog')).toHaveTextContent('New Account Type');
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'New Account' } });
  choose('Person Type', 'Core Member');
  fireEvent.click(screen.getByLabelText('Group One'));
  choose('Form', 'Active Form');
  fireEvent.click(screen.getByText('Save Account Type'));
  await screen.findByText('Account type saved.');
  expect(screen.getByLabelText('Authorization Code')).toHaveValue('draft-code');
  expect(screen.getByLabelText('Resident')).toBeChecked();
  expect(screen.getByLabelText('New Account')).not.toBeChecked();
  expect(screen.getByLabelText('Edit New Account').querySelector('svg')).not.toBeNull();
  fireEvent.click(screen.getByLabelText('Edit New Account'));
  expect(screen.getByLabelText('Description')).toHaveValue('New Account');
});
