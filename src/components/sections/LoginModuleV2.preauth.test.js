import React from 'react';
import { fireEvent, render, screen, wait, act } from '@testing-library/react';
import LoginModuleV2 from './LoginModuleV2';
import { dbClient } from '../../util/AVAUtilities';
import { sendMessages } from '../../util/AVAMessages';
import { Auth } from 'aws-amplify';

const genericPrompt = "If an account matches this information, we'll send a security code to the e-Mail address or phone number you entered.";
const genericTfaMessage = "If an account matches this information, you'll receive a security code. Enter it below to continue, or return to sign-in to check your entry.";
let mockStyle = {};
let mockClientId = 'client';
let mockCookieValues = {};
const mockRemoveCookie = jest.fn();
const mockSetCookie = jest.fn();
jest.mock('../../hooks/useSession', () => () => ({
  state: { session: { client_id: mockClientId, client_name: 'Theseus Clinic', client_style: mockStyle } },
  dispatch: jest.fn(),
}));
jest.mock('aws-amplify', () => ({ Auth: { signIn: jest.fn() } }));
jest.mock('react-cookie', () => ({ useCookies: () => [mockCookieValues, mockSetCookie, mockRemoveCookie] }));
jest.mock('../../hooks/useIosCheck', () => () => [false]);
jest.mock('../../util/AVAUtilities', () => ({
  dbClient: { get: jest.fn(), query: jest.fn(), scan: jest.fn(), update: jest.fn() },
  uuid: () => 'verify',
  validatePhone: value => {
    const digits = String(value || '').replace(/\D/g, '');
    return { isPhoneNumber: digits.length >= 10, dial: `+1${digits.slice(-10)}` };
  }
}));
jest.mock('../../util/AVAMessages', () => ({ sendMessages: jest.fn() }));
jest.mock('../../util/AVAStyles', () => ({ AVAclasses: () => ({}), AVADefaults: () => ({}), AVATextStyle: () => ({}) }));
jest.mock('../../util/AVAGroups', () => ({}));
jest.mock('../../util/AVACalendars', () => ({}));
jest.mock('../../util/AVADateTime', () => ({}));
jest.mock('../../util/MakeAVAMenu', () => () => null);
jest.mock('./QuickAdd', () => props => (
  <div>
    <div data-testid='quick-add'>{JSON.stringify(props.options)}</div>
    <button onClick={() => props.onClose(['new-person'], 'after_creation')}>Finish Account Creation</button>
  </div>
));

beforeEach(() => {
  jest.clearAllMocks();
  mockStyle = {};
  mockClientId = 'client';
  mockCookieValues = {};
  window.history.replaceState({}, '', '/');
  window.matchMedia = jest.fn(() => ({ matches: false, addListener: jest.fn(), removeListener: jest.fn() }));
  dbClient.get.mockImplementation(() => ({ promise: async () => ({}) }));
  dbClient.update.mockImplementation(() => ({ promise: async () => ({}) }));
  sendMessages.mockResolvedValue([{ sent: true }]);
  dbClient.query.mockImplementation(() => ({ promise: async () => ({ Items: [
    { client_id: 'client', preauth_key: 'Default-Code', preauth_data: { account_type: 'resident' } },
    { client_id: 'client', preauth_key: 'Manual-Code', preauth_data: { account_type: 'visitor' } },
  ] }) }));
  dbClient.scan.mockImplementation(() => ({ promise: async () => ({ Items: [] }) }));
});

function open(preAuth) {
  mockStyle = preAuth === undefined ? {} : { preAuth };
  render(<LoginModuleV2 initialStep='preauth' />);
}

function codeInput() {
  return screen.getByText('Authorization code', { selector: 'label' }).parentElement.querySelector('input');
}

it.each([true, 1, 'true', 'false'])('requires manual entry when require_pre_auth is truthy (%s)', value => {
  open({ require_pre_auth: value, default_code: 'Default-Code' });
  expect(screen.queryByText('Skip')).not.toBeInTheDocument();
  expect(screen.getByText("New accounts require an authorization code. Please check with Theseus Clinic if you don't have one.")).toBeInTheDocument();
});

it.each([false, null, 0, '', undefined])('uses the default code on Skip when require_pre_auth is falsy (%s)', async value => {
  open({ require_pre_auth: value, default_code: ' default-code ' });
  fireEvent.click(screen.getByText('Skip'));
  const quickAdd = await screen.findByTestId('quick-add');
  expect(JSON.parse(quickAdd.textContent)).toEqual({
    client_id: 'client', preauth_code: 'Default-Code', source: 'login_preauth',
  });
  expect(dbClient.query.mock.calls[0][0]).toMatchObject({
    TableName: 'PreAuthorization', ExpressionAttributeValues: { ':c': 'client' },
  });
  expect(dbClient.scan).not.toHaveBeenCalled();
});

it('allows skipping when the entire preAuth configuration is absent but requires a code without a default', () => {
  open();
  fireEvent.click(screen.getByText('Skip'));
  expect(screen.getByText(/No default authorization code is configured/)).toBeInTheDocument();
  expect(screen.queryByTestId('quick-add')).not.toBeInTheDocument();
  expect(dbClient.query).not.toHaveBeenCalled();
});

it.each([{}, { default_code: '' }, { default_code: 'missing' }])('warns for missing/invalid defaults %j and accepts a manual code afterward', async config => {
  open({ require_pre_auth: false, ...config });
  fireEvent.click(screen.getByText('Skip'));
  expect(await screen.findByText(/Please enter a valid authorization code to continue/)).toBeInTheDocument();
  expect(screen.queryByTestId('quick-add')).not.toBeInTheDocument();
  fireEvent.change(codeInput(), { target: { value: 'manual-code' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(JSON.parse((await screen.findByTestId('quick-add')).textContent).preauth_code).toBe('Manual-Code');
});

it.each([true, false])('uses the entered code rather than the default on Continue (required=%s)', async required => {
  open({ require_pre_auth: required, default_code: 'Default-Code' });
  fireEvent.change(codeInput(), { target: { value: ' Manual-code ' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(JSON.parse((await screen.findByTestId('quick-add')).textContent).preauth_code).toBe('Manual-Code');
});

it('uses the default rather than text in the input on Skip', async () => {
  open({ default_code: 'Default-Code' });
  fireEvent.change(codeInput(), { target: { value: 'Manual-Code' } });
  fireEvent.click(screen.getByText('Skip'));
  expect(JSON.parse((await screen.findByTestId('quick-add')).textContent).preauth_code).toBe('Default-Code');
});

it('keeps an invalid manual code at the prompt even when a valid default exists', async () => {
  open({ default_code: 'Default-Code' });
  fireEvent.change(codeInput(), { target: { value: 'Not-a-code' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(await screen.findByText('That authorization code was not recognized. Please check it and try again.')).toBeInTheDocument();
  expect(screen.queryByTestId('quick-add')).not.toBeInTheDocument();
  expect(codeInput().value).toBe('Not-a-code');
});

it('continues manual code entry with Enter', async () => {
  open({ require_pre_auth: true });
  fireEvent.change(codeInput(), { target: { value: 'Manual-Code' } });
  fireEvent.keyDown(codeInput(), { key: 'Enter' });
  expect(JSON.parse((await screen.findByTestId('quick-add')).textContent).preauth_code).toBe('Manual-Code');
});

it('searches subsequent lookup pages before treating a default as invalid', async () => {
  const lastKey = { client_id: 'client', preauth_key: 'first-page' };
  dbClient.query.mockImplementationOnce(() => ({ promise: async () => ({ Items: [], LastEvaluatedKey: lastKey }) }));
  open({ default_code: 'Default-Code' });
  fireEvent.click(screen.getByText('Skip'));
  await screen.findByTestId('quick-add');
  expect(dbClient.query.mock.calls[1][0].ExclusiveStartKey).toEqual(lastKey);
});

it('reports lookup errors without proceeding and re-enables actions', async () => {
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  dbClient.query.mockImplementationOnce(() => ({ promise: async () => { throw new Error('offline'); } }));
  open({ default_code: 'Default-Code' });
  fireEvent.click(screen.getByText('Skip'));
  expect(await screen.findByText('Unable to check the authorization code right now. Please try again.')).toBeInTheDocument();
  expect(screen.queryByTestId('quick-add')).not.toBeInTheDocument();
  expect(screen.getByText('Skip').closest('button').disabled).toBe(false);
  expect(errorLog).toHaveBeenCalled();
  errorLog.mockRestore();
});

it('disables the input and both actions while a code lookup is pending', async () => {
  let resolveQuery;
  dbClient.query.mockImplementationOnce(() => ({ promise: () => new Promise(resolve => { resolveQuery = resolve; }) }));
  open({ default_code: 'Default-Code' });
  fireEvent.change(codeInput(), { target: { value: 'Manual-Code' } });
  fireEvent.click(screen.getByText('Skip'));
  expect(codeInput().disabled).toBe(true);
  expect(screen.getByText('Continue').closest('button').disabled).toBe(true);
  expect(screen.getByText('Skip').closest('button').disabled).toBe(true);
  await act(async () => { resolveQuery({ Items: [] }); });
  await wait(() => expect(codeInput().disabled).toBe(false));
});

function input(label) {
  return screen.getByText(label, { selector: 'label' }).parentElement.querySelector('input');
}

function knownAccounts(count = 1, sessionFields = {}) {
  dbClient.get.mockImplementation(request => ({ promise: async () => {
    if (request.TableName === 'People' && /^person-\d$/.test(request.Key.person_id)) {
      return { Item: {
        person_id: request.Key.person_id, client_id: 'client', name: { first: request.Key.person_id },
        contact_info: { email: { address: 'known@example.com' }, cell: { number: '+14235550123' } }
      } };
    }
    if (request.TableName === 'SessionsV2') {
      return { Item: { session_id: request.Key.session_id, client_id: 'client', requirePassword: true, ...sessionFields } };
    }
    return {};
  } }));
  const originalQuery = dbClient.query.getMockImplementation();
  dbClient.query.mockImplementation(request => request.TableName === 'PeopleAccounts'
    ? { promise: async () => ({ Items: Array.from({ length: count }, (_, index) => ({ person_id: `person-${index}` })) }) }
    : originalQuery(request));
}

function enterIdentifier(value) {
  fireEvent.change(input('User ID, e-Mail Address, or Phone Number'), { target: { value } });
}

async function verifyContact() {
  const sendButton = await screen.findByText('Send Code');
  await act(async () => { fireEvent.click(sendButton); });
  const label = await screen.findByText('Security code', { selector: 'label' });
  fireEvent.change(label.parentElement.querySelector('input'), { target: { value: 'verify' } });
  await act(async () => { fireEvent.click(screen.getByText('Continue')); });
}

it('always offers both actions and rejects creating an account from a known user ID', async () => {
  knownAccounts();
  render(<LoginModuleV2 />);
  expect(screen.getByText('Sign In')).toBeInTheDocument();
  expect(screen.getByText('Create Account')).toBeInTheDocument();
  enterIdentifier('person-0');
  fireEvent.click(screen.getByText('Create Account'));
  await screen.findByText('You already have an account. Please use the sign in option.');
  expect(screen.getByRole('dialog').querySelectorAll('button')).toHaveLength(1);
  expect(sendMessages).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Return'));
  fireEvent.click(screen.getByText('Sign In'));
  await screen.findByText('Password', { selector: 'label' });
  expect(sendMessages).not.toHaveBeenCalled();
});

it.each(['new@example.com', '(423) 555-0123'])('shows generic sign-in and code entry for unknown contact %s without sending or accepting a code', async value => {
  dbClient.query.mockImplementation(() => ({ promise: async () => ({ Items: [] }) }));
  render(<LoginModuleV2 />);
  enterIdentifier(value);
  fireEvent.click(screen.getByText('Sign In'));
  await screen.findByText(genericPrompt);
  expect(screen.getByRole('dialog').querySelectorAll('button')).toHaveLength(2);
  fireEvent.click(screen.getByText('Return'));
  expect(input('User ID, e-Mail Address, or Phone Number').value).toBe(value);
  fireEvent.click(screen.getByText('Sign In'));
  await verifyContact();
  expect(screen.getByText(genericTfaMessage)).toBeInTheDocument();
  expect(screen.getByText('Incorrect security code. Please try again.')).toBeInTheDocument();
  expect(screen.queryByText('Is this your account?')).toBeNull();
  expect(screen.queryByText('Which account is yours?')).toBeNull();
  expect(Auth.signIn).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Back'));
  expect(input('User ID, e-Mail Address, or Phone Number').value).toBe(value);
  expect(sendMessages).not.toHaveBeenCalled();
});

it.each([
  ['new@example.com', ' NEW@EXAMPLE.COM ', 'e-Mail address'],
  ['(423) 555-0123', '+1 423-555-0123', 'phone number']
])('requires matching re-entry of unknown contact %s without sending TFA', async (value, confirmation, label) => {
  mockStyle = { no_tfa: true, preAuth: { require_pre_auth: true } };
  const originalQuery = dbClient.query.getMockImplementation();
  dbClient.query.mockImplementation(request => request.TableName === 'PeopleAccounts'
    ? { promise: async () => ({ Items: [] }) } : originalQuery(request));
  render(<LoginModuleV2 />);
  enterIdentifier(value);
  fireEvent.click(screen.getByText('Create Account'));
  await screen.findByText(`Please re-enter your ${label} to confirm it before creating your account.`);
  expect(screen.queryByText('Send Code')).toBeNull();
  fireEvent.change(input(`Re-enter your ${label}`), { target: { value: 'wrong' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(screen.getByText(/do not match/)).toBeInTheDocument();
  expect(screen.queryByText('Authorization code', { selector: 'label' })).toBeNull();
  fireEvent.change(input(`Re-enter your ${label}`), { target: { value: confirmation } });
  fireEvent.click(screen.getByText('Continue'));
  fireEvent.change(codeInput(), { target: { value: 'Manual-Code' } });
  fireEvent.click(screen.getByText('Continue'));
  const options = JSON.parse((await screen.findByTestId('quick-add')).textContent);
  expect(options).toMatchObject({ source: 'login_preauth', contact_value: value, require_contact_verification: true });
  expect(options.preauth_person_id).toBeUndefined();
  expect(sendMessages).not.toHaveBeenCalled();
});

it.each([
  [1, 'known@example.com', 'email'],
  [2, '(423) 555-0123', 'sms']
])('verifies contact sign-in and lets the user select among %s accounts', async (count, value, method) => {
  knownAccounts(count);
  mockStyle = { no_tfa: true };
  render(<LoginModuleV2 />);
  enterIdentifier(value);
  fireEvent.click(screen.getByText('Sign In'));
  await screen.findByText(genericPrompt);
  fireEvent.click(screen.getByText('Send Code'));
  await screen.findByText(genericTfaMessage);
  fireEvent.change(input('Security code'), { target: { value: 'wrong' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(screen.getByText('Incorrect security code. Please try again.')).toBeInTheDocument();
  fireEvent.change(input('Security code'), { target: { value: 'verify' } });
  await act(async () => { fireEvent.click(screen.getByText('Continue')); });
  expect(sendMessages).toHaveBeenCalledWith(expect.objectContaining({
    recipientList: ['person-0'], preferred_method: method, messageText: expect.stringContaining('verify')
  }));
  expect(screen.getByText(count === 1 ? 'Is this your account?' : 'Which account is yours?')).toBeInTheDocument();
  fireEvent.click(screen.getByText(`person-${count - 1}`));
  await screen.findByText('Password', { selector: 'label' });
});

it.each(['Return', 'Sign In', 'Create an Additional Account'])('offers %s after verifying create-account contact with existing accounts', async action => {
  knownAccounts(2);
  render(<LoginModuleV2 />);
  enterIdentifier('known@example.com');
  fireEvent.click(screen.getByText('Create Account'));
  await verifyContact();
  await screen.findByText('You already have an account. Do you want to log in or create another account with the same e-Mail address?');
  expect(screen.getByRole('dialog').querySelectorAll('button')).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: action }));
  if (action === 'Return') {
    expect(screen.getByText('Create Account')).toBeInTheDocument();
  } else if (action === 'Sign In') {
    expect(screen.getByText('Which account is yours?')).toBeInTheDocument();
  } else {
    expect(screen.getByText('Authorization code', { selector: 'label' })).toBeInTheDocument();
  }
  expect(sendMessages).toHaveBeenCalledTimes(1);
});

it.each(['reject', 'unsent'])('keeps sign-in delivery failures (%s) private on the generic code-entry screen', async failure => {
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  knownAccounts();
  if (failure === 'reject') { sendMessages.mockRejectedValueOnce(new Error('offline')); }
  else { sendMessages.mockResolvedValueOnce([{ sent: false }]); }
  render(<LoginModuleV2 />);
  enterIdentifier('known@example.com');
  fireEvent.click(screen.getByText('Sign In'));
  await verifyContact();
  expect(screen.getByText(genericTfaMessage)).toBeInTheDocument();
  expect(screen.getByText('Incorrect security code. Please try again.')).toBeInTheDocument();
  expect(screen.queryByText('We could not send a security code at this time. Please try again.')).toBeNull();
  expect(errorLog).toHaveBeenCalled();
  expect(Auth.signIn).not.toHaveBeenCalled();
  errorLog.mockRestore();
});

it('preserves the delivery failure message for Create Account with a known contact', async () => {
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  knownAccounts();
  sendMessages.mockResolvedValueOnce([{ sent: false }]);
  render(<LoginModuleV2 />);
  enterIdentifier('known@example.com');
  fireEvent.click(screen.getByText('Create Account'));
  fireEvent.click(await screen.findByText('Send Code'));
  await screen.findByText('We could not send a security code at this time. Please try again.');
  expect(screen.queryByText('Security code', { selector: 'label' })).toBeNull();
  errorLog.mockRestore();
});

it('logs lookup failures but still shows the same generic contact sign-in screens', async () => {
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  dbClient.query.mockImplementation(() => ({ promise: async () => { throw new Error('offline'); } }));
  render(<LoginModuleV2 />);
  enterIdentifier('new@example.com');
  fireEvent.click(screen.getByText('Sign In'));
  await screen.findByText(genericPrompt);
  await verifyContact();
  expect(screen.getByText(genericTfaMessage)).toBeInTheDocument();
  expect(screen.getByText('Incorrect security code. Please try again.')).toBeInTheDocument();
  expect(errorLog).toHaveBeenCalled();
  expect(sendMessages).not.toHaveBeenCalled();
  errorLog.mockRestore();
});

it('ignores a late security-code delivery after returning and starting an unknown-contact sign-in', async () => {
  knownAccounts();
  let finishDelivery;
  sendMessages.mockImplementationOnce(() => new Promise(resolve => { finishDelivery = resolve; }));
  render(<LoginModuleV2 />);
  enterIdentifier('known@example.com');
  fireEvent.click(screen.getByText('Sign In'));
  fireEvent.click(await screen.findByText('Send Code'));
  await screen.findByText('Security code', { selector: 'label' });
  await wait(() => expect(sendMessages).toHaveBeenCalled());
  fireEvent.click(screen.getByText('Back'));
  dbClient.query.mockImplementation(() => ({ promise: async () => ({ Items: [] }) }));
  enterIdentifier('new@example.com');
  fireEvent.click(screen.getByText('Sign In'));
  await screen.findByText(genericPrompt);
  fireEvent.click(screen.getByText('Send Code'));
  await screen.findByText('Security code', { selector: 'label' });
  await act(async () => { finishDelivery([{ sent: true }]); });
  fireEvent.change(input('Security code'), { target: { value: 'verify' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(screen.getByText('Incorrect security code. Please try again.')).toBeInTheDocument();
  expect(Auth.signIn).not.toHaveBeenCalled();
});

it('confirms an unknown contact at the global sign-in screen before a code establishes the client', async () => {
  mockClientId = null;
  dbClient.query.mockImplementation(() => ({ promise: async () => ({ Items: [] }) }));
  dbClient.scan.mockImplementation(() => ({ promise: async () => ({ Items: [
    { client_id: 'client', preauth_key: 'Manual-Code', preauth_data: { account_type: 'visitor' } }
  ] }) }));
  render(<LoginModuleV2 />);
  enterIdentifier('new@example.com');
  fireEvent.click(screen.getByText('Create Account'));
  await screen.findByText('Re-enter your e-Mail address', { selector: 'label' });
  fireEvent.change(input('Re-enter your e-Mail address'), { target: { value: 'new@example.com' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(sendMessages).not.toHaveBeenCalled();
  fireEvent.change(codeInput(), { target: { value: 'Manual-Code' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(JSON.parse((await screen.findByTestId('quick-add')).textContent)).toMatchObject({ client_id: 'client', contact_value: 'new@example.com' });
});

it('returns to sign-in after creation instead of logging in via a user URL', async () => {
  open({ default_code: 'Default-Code' });
  fireEvent.click(screen.getByText('Skip'));
  await screen.findByTestId('quick-add');
  fireEvent.click(screen.getByText('Finish Account Creation'));
  expect(screen.queryByTestId('quick-add')).toBeNull();
  expect(screen.getByText('Sign In')).toBeInTheDocument();
  expect(screen.getByText('Your account has been created. Please sign in to continue.')).toBeInTheDocument();
  expect(window.location.search).toBe('?client=client&after_creation=true');
  expect(mockRemoveCookie).toHaveBeenCalledWith('AVAuser', { path: '/' });
  expect(Auth.signIn).not.toHaveBeenCalled();
});

it('requires first-login TFA for an unverified new user ID, even with no_tfa', async () => {
  knownAccounts(1, { require_contact_verification: true });
  mockStyle = { no_tfa: true };
  render(<LoginModuleV2 />);
  enterIdentifier('person-0');
  fireEvent.click(screen.getByText('Sign In'));
  await screen.findByText('We will send a code to known@example.com.');
  expect(screen.queryByText('Password', { selector: 'label' })).toBeNull();
  fireEvent.click(screen.getByText('Send Code'));
  await screen.findByText('Security code', { selector: 'label' });
  fireEvent.change(input('Security code'), { target: { value: 'wrong' } });
  fireEvent.click(screen.getByText('Continue'));
  expect(dbClient.update).not.toHaveBeenCalled();
  fireEvent.change(input('Security code'), { target: { value: 'verify' } });
  fireEvent.click(screen.getByText('Continue'));
  await screen.findByText('Password', { selector: 'label' });
  expect(dbClient.update).toHaveBeenCalledWith(expect.objectContaining({
    TableName: 'SessionsV2', Key: { session_id: 'person-0' },
    UpdateExpression: 'SET require_contact_verification = :verified',
    ExpressionAttributeValues: { ':verified': false }
  }));
});

it.each(['url', 'cookie'])('does not automatically log in an unverified new account from a %s', async source => {
  knownAccounts(1, { require_contact_verification: true });
  if (source === 'url') { window.history.replaceState({}, '', '/?user=person-0'); }
  else { mockCookieValues = { AVAuser: { user_id: 'person-0' } }; }
  render(<LoginModuleV2 />);
  await screen.findByText('Please sign in to verify the contact information for your new account.');
  expect(input('User ID, e-Mail Address, or Phone Number').value).toBe('person-0');
  expect(Auth.signIn).not.toHaveBeenCalled();
});

it('does not advance when first-login verification cannot be recorded', async () => {
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  knownAccounts(1, { require_contact_verification: true });
  dbClient.update.mockImplementation(() => ({ promise: async () => { throw new Error('offline'); } }));
  render(<LoginModuleV2 />);
  enterIdentifier('person-0');
  fireEvent.click(screen.getByText('Sign In'));
  await verifyContact();
  await screen.findByText('Unable to finish verifying your account. Please try again.');
  expect(screen.queryByText('Password', { selector: 'label' })).toBeNull();
  errorLog.mockRestore();
});

it('uses the exact stored casing for a newly generated User ID and its session', async () => {
  dbClient.get.mockImplementation(request => ({ promise: async () => {
    if (request.TableName === 'People' && request.Key.person_id === 'NEW123') {
      return { Item: { person_id: 'NEW123', client_id: 'client', contact_info: { email: { address: 'known@example.com' } } } };
    }
    if (request.TableName === 'SessionsV2' && request.Key.session_id === 'NEW123') {
      return { Item: { session_id: 'NEW123', require_contact_verification: true, requirePassword: true } };
    }
    return {};
  } }));
  render(<LoginModuleV2 />);
  enterIdentifier('NEW123');
  fireEvent.click(screen.getByText('Sign In'));
  await verifyContact();
  await screen.findByText('Password', { selector: 'label' });
  expect(dbClient.update).toHaveBeenCalledWith(expect.objectContaining({ Key: { session_id: 'NEW123' } }));
});
