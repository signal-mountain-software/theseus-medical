import React from 'react';
import {
  Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, FormControlLabel, IconButton, List, ListItem, ListItemText, MenuItem, TextField, Typography
} from '@material-ui/core';
import makeStyles from '@material-ui/core/styles/makeStyles';
import EditIcon from '@material-ui/icons/Edit';
import { Alert } from '@material-ui/lab';
import useSession from '../../hooks/useSession';
import { SET_SESSION } from '../../contexts/Session/actions';
import { dbClient, uuid } from '../../util/AVAUtilities';
import { getGroupAccess, getGroupHierarchy, expandGroupIdsWithAncestors } from '../../util/AVAGroups';
import { isFormActive } from '../../util/AVAForms';
import { PERSON_TYPE_LABELS } from '../../util/AVAPersonType';
import { AVAclasses } from '../../util/AVAStyles';
import FormBuilder from './FormBuilder';
import AVAConfirm from '../forms/AVAConfirm';
import GroupAssignments from '../sections/GroupAssignments';

const useStyles = makeStyles(theme => ({
  content: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    overflow: 'hidden'
  },
  columns: {
    display: 'flex',
    flex: '1 1 0',
    minHeight: 0,
    [theme.breakpoints.down('xs')]: { flexDirection: 'column' }
  },
  column: {
    width: '50%',
    minWidth: 0,
    minHeight: 0,
    overflowY: 'auto',
    [theme.breakpoints.down('xs')]: { width: '100%', flex: '1 1 0' }
  },
  codeColumn: {
    display: 'flex',
    flexDirection: 'column',
    overflowY: 'hidden',
    paddingRight: theme.spacing(2)
  },
  codeList: {
    flex: '1 1 0',
    minHeight: 0,
    overflowY: 'auto'
  },
  accountColumn: {
    display: 'flex',
    flexDirection: 'column',
    borderLeft: '1px solid #ddd',
    paddingLeft: theme.spacing(2)
  },
  accountList: {
    flex: '1 0 120px',
    overflowY: 'auto'
  }
}));

const queryClientRecords = async (table, clientId, consistentRead = false) => {
  const items = [];
  let lastKey;
  do {
    const result = await dbClient.query({
      TableName: table,
      KeyConditionExpression: 'client_id = :client',
      ExpressionAttributeValues: { ':client': clientId },
      ...(consistentRead ? { ConsistentRead: true } : {}),
      ...(lastKey ? { ExclusiveStartKey: lastKey } : {})
    }).promise();
    items.push(...(result.Items || []));
    lastKey = result.LastEvaluatedKey;
  } while (lastKey);
  return items;
};

const accountLabel = (account) => account.account_description || account.account_type;
const selectedAccounts = (value) => Array.isArray(value) ? value : value ? [value] : [];
const toggleSelection = (values, id) => values.includes(id)
  ? values.filter(value => value !== id)
  : [...values, id];

const toggleGroupLeaf = (values, id, hierarchy) => {
  if (!values.includes(id)) {
    return [...expandGroupIdsWithAncestors([...values, id], hierarchy)];
  }
  let next = values.filter(value => value !== id);
  const byId = new Map(hierarchy.map(group => [group.id, group]));
  const visited = new Set([id]);
  let parent = byId.get(id)?.belongs_to;
  while (parent && parent !== '__TOP__' && !visited.has(parent)) {
    const ancestor = parent;
    visited.add(ancestor);
    const withoutParent = next.filter(value => value !== ancestor);
    if (!expandGroupIdsWithAncestors(withoutParent, hierarchy).has(ancestor)) {
      next = withoutParent;
    }
    parent = byId.get(ancestor)?.belongs_to;
  }
  return next;
};

export default function AccountAuthorizationManager({ onClose }) {
  const { state, dispatch } = useSession();
  const AVAClass = AVAclasses();
  const classes = useStyles();
  const clientId = state.session?.client_id;
  const userId = state.session?.user_id || state.user?.person_id || state.session?.person_id;
  const [accounts, setAccounts] = React.useState([]);
  const [accountSnapshot, setAccountSnapshot] = React.useState(undefined);
  const [forms, setForms] = React.useState([]);
  const [groups, setGroups] = React.useState([]);
  const [groupHierarchy, setGroupHierarchy] = React.useState([]);
  const [nonLeafGroupIds, setNonLeafGroupIds] = React.useState(new Set());
  const [codes, setCodes] = React.useState([]);
  const [accountDraft, setAccountDraft] = React.useState(null);
  const [codeDraft, setCodeDraft] = React.useState(null);
  const [showFormBuilder, setShowFormBuilder] = React.useState(false);
  const [confirmAction, setConfirmAction] = React.useState(null);
  const [confirmRename, setConfirmRename] = React.useState(false);
  const [notice, setNotice] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [loaded, setLoaded] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const savingRef = React.useRef(false);
  const formIds = new Set(forms.map(form => form.form_id));
  let createFormValue = '__create_new_form__';
  while (formIds.has(createFormValue) || accountDraft?.formId === createFormValue) {
    createFormValue += '_';
  }

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoaded(false);
    setNotice(null);
    try {
      if (!clientId || !userId) {
        throw new Error('An active client and user are required.');
      }
      const [configResult, allForms, allGroups, allCodes] = await Promise.all([
        dbClient.get({
          TableName: 'Customizations',
          Key: { client_id: clientId, custom_key: 'new_account_form' },
          ConsistentRead: true
        }).promise(),
        queryClientRecords('Forms', clientId),
        queryClientRecords('Groups', clientId),
        queryClientRecords('PreAuthorization', clientId, true)
      ]);
      const configured = configResult.Item?.customization_value;
      if (configured !== undefined && !Array.isArray(configured)) {
        throw new Error('The new_account_form customization must contain an array.');
      }
      const ids = (configured || []).map(account => account?.account_type);
      if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) {
        throw new Error('Account types must have unique, non-empty account_type values.');
      }
      const [accessible, rejected] = await getGroupAccess(clientId, userId, { groupRecords: allGroups });
      const access = { ...accessible, ...rejected };
      const accessibleIds = new Set(allGroups.filter(group => access[group.group_id]?.is_accessible)
        .map(group => group.group_id));
      const contextIds = expandGroupIdsWithAncestors([...accessibleIds], allGroups);
      const hierarchyRecords = allGroups.filter(group => contextIds.has(group.group_id)).map(group =>
        accessibleIds.has(group.group_id) ? group : { ...group, name: `${group.group_id} (not accessible)` });
      const hierarchy = hierarchyRecords.length
        ? await getGroupHierarchy(clientId, { sort: true, groupRecords: hierarchyRecords, includeAll: true })
        : { hierarchy: [] };
      if (!Array.isArray(hierarchy.hierarchy)) {
        throw new Error('Unable to build the group hierarchy.');
      }
      setGroupHierarchy(hierarchy.hierarchy);
      setNonLeafGroupIds(new Set(['__TOP__', ...allGroups.map(group => group.belongs_to).filter(Boolean)]));
      setGroups(allGroups.filter(group => access[group.group_id]?.is_accessible)
        .map(group => ({ id: group.group_id, name: group.name || group.group_name || group.group_id }))
        .sort((a, b) => a.name.localeCompare(b.name)));
      setForms(allForms.filter(isFormActive).sort((a, b) =>
        (a.form_name || a.form_id).localeCompare(b.form_name || b.form_id)));
      setAccounts(configured || []);
      setAccountSnapshot(configured);
      setCodes(allCodes.sort((a, b) => a.preauth_key.localeCompare(b.preauth_key)));
      setLoaded(true);
    } catch (error) {
      console.error('Unable to load account and authorization settings:', error);
      setNotice({ severity: 'error', message: `Unable to load settings: ${error.message || error}. Exit and reopen to try again.` });
    } finally {
      setLoading(false);
    }
  }, [clientId, userId]);

  React.useEffect(() => { loadData(); }, [loadData]);

  const codeDirty = codeDraft && (!codeDraft.original
    ? !!(codeDraft.key || codeDraft.accountTypes.length)
    : codeDraft.key !== codeDraft.original.preauth_key
      || JSON.stringify(codeDraft.accountTypes) !== JSON.stringify(selectedAccounts(codeDraft.original.preauth_data?.account_type)));

  const confirmDiscard = (action, dirty) => {
    if (dirty) {
      setConfirmAction(() => action);
    } else {
      action();
    }
  };

  const beginAccount = (account) => {
    setNotice(null);
    setAccountDraft({
      original: account || null,
      description: account?.account_description || '',
      personType: account?.person_type || '',
      groupIds: [...expandGroupIdsWithAncestors(
        Array.isArray(account?.default_groups) ? account.default_groups : [], groupHierarchy
      )],
      formId: account?.form_id || ''
    });
  };

  const beginCode = (code) => {
    setNotice(null);
    setCodeDraft({
      original: code || null,
      key: code?.preauth_key || '',
      accountTypes: selectedAccounts(code?.preauth_data?.account_type)
    });
  };

  const saveAccount = async () => {
    if (savingRef.current || !accountDraft) { return; }
    const description = accountDraft.description.trim();
    const accessibleIds = new Set(groups.map(group => group.id));
    const existingGroups = new Set(accountDraft.original?.default_groups || []);
    if (!description || !['staff', 'family', 'core', 'guest'].includes(accountDraft.personType)
      || accountDraft.groupIds.length === 0 || !accountDraft.formId) {
      setNotice({ severity: 'error', message: 'Enter a description, person type, at least one group, and an active form.' });
      return;
    }
    const permittedIds = expandGroupIdsWithAncestors(
      accountDraft.groupIds.filter(id => accessibleIds.has(id) || existingGroups.has(id)), groupHierarchy
    );
    if (accountDraft.groupIds.some(id => !permittedIds.has(id))) {
      setNotice({ severity: 'error', message: 'One or more selected groups are not accessible to you.' });
      return;
    }
    if (!forms.some(form => form.form_id === accountDraft.formId)
      && accountDraft.formId !== accountDraft.original?.form_id) {
      setNotice({ severity: 'error', message: 'Select an active form.' });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      let accountType = accountDraft.original?.account_type;
      if (!accountType) {
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate = `account_${uuid(16)}`;
          if (!accounts.some(account => account.account_type === candidate)) {
            accountType = candidate;
            break;
          }
        }
        if (!accountType) { throw new Error('Unable to generate a unique account type.'); }
      }
      const updated = {
        ...(accountDraft.original || { restrict_to_admin: false, family_role: 'none' }),
        account_description: description,
        capture_header: description,
        account_type: accountType,
        person_type: accountDraft.personType,
        default_groups: accountDraft.groupIds,
        form_id: accountDraft.formId
      };
      const nextAccounts = accountDraft.original
        ? accounts.map(account => account.account_type === accountType ? updated : account)
        : [...accounts, updated];
      await dbClient.update({
        TableName: 'Customizations',
        Key: { client_id: clientId, custom_key: 'new_account_form' },
        UpdateExpression: 'SET #value = :value',
        ConditionExpression: accountSnapshot === undefined ? 'attribute_not_exists(#value)' : '#value = :previous',
        ExpressionAttributeNames: { '#value': 'customization_value' },
        ExpressionAttributeValues: {
          ':value': nextAccounts,
          ...(accountSnapshot === undefined ? {} : { ':previous': accountSnapshot })
        }
      }).promise();
      setAccounts(nextAccounts);
      setAccountSnapshot(nextAccounts);
      dispatch({ type: SET_SESSION, payload: { ...state.session, new_account_form: nextAccounts } });
      setAccountDraft(null);
      setNotice({ severity: 'success', message: 'Account type saved.' });
    } catch (error) {
      console.error('Unable to save account type:', error);
      setNotice({
        severity: 'error',
        message: error.code === 'ConditionalCheckFailedException'
          ? 'Account types changed elsewhere. Cancel your edits, then exit and reopen before saving again.'
          : `Unable to save account type: ${error.message || error}`
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveCode = async () => {
    if (savingRef.current || !codeDraft) { return; }
    const key = codeDraft.key.trim().toLowerCase();
    const validTypes = new Set(accounts.map(account => account.account_type));
    if (codeDraft.accountTypes.some(type => !validTypes.has(type))) {
      setNotice({ severity: 'error', message: 'A selected account type is no longer available. Uncheck it before saving.' });
      return;
    }
    if (!key || codeDraft.accountTypes.length === 0) {
      setNotice({ severity: 'error', message: 'Enter a code and select at least one available account type.' });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const preauthData = {
        ...(codeDraft.original?.preauth_data || {}),
        account_type: codeDraft.accountTypes.length === 1 ? codeDraft.accountTypes[0] : codeDraft.accountTypes
      };
      if (preauthData.multiples == null || preauthData.multiples === '') {
        preauthData.multiples = 'prohibited';
      }
      const old = codeDraft.original;
      const renaming = old && key !== old.preauth_key.toLowerCase();
      if (!old || renaming) {
        const latestCodes = await queryClientRecords('PreAuthorization', clientId, true);
        if (latestCodes.some(code => code.preauth_key !== old?.preauth_key
          && String(code.preauth_key).toLowerCase() === key)) {
          setNotice({ severity: 'error', message: 'That authorization code already exists for this client.' });
          return;
        }
      }
      let savedRecord;
      if (renaming) {
        const result = await dbClient.get({
          TableName: 'PreAuthorization',
          Key: { client_id: clientId, preauth_key: old.preauth_key },
          ConsistentRead: true
        }).promise();
        if (!result.Item) {
          throw new Error('The original authorization code no longer exists. Cancel your edits, then exit and reopen before trying again.');
        }
        const current = result.Item;
        const names = { '#key': 'preauth_key' };
        const values = {};
        const conditions = ['attribute_exists(#key)'];
        const attributes = new Set([
          ...Object.keys(current).filter(name => name !== 'client_id' && name !== 'preauth_key'),
          'preauth_data', 'one_time_use', 'used_by', 'used_at'
        ]);
        [...attributes].forEach((name, index) => {
          const nameToken = `#field${index}`;
          const valueToken = `:field${index}`;
          const source = name === 'preauth_data' ? old : current;
          names[nameToken] = name;
          if (Object.prototype.hasOwnProperty.call(source, name)) {
            values[valueToken] = source[name];
            conditions.push(`${nameToken} = ${valueToken}`);
          } else {
            conditions.push(`attribute_not_exists(${nameToken})`);
          }
        });
        const record = { ...current, preauth_key: key, preauth_data: preauthData };
        await dbClient.transactWrite({
          TransactItems: [
            { Delete: {
              TableName: 'PreAuthorization',
              Key: { client_id: clientId, preauth_key: old.preauth_key },
              ConditionExpression: conditions.join(' AND '),
              ExpressionAttributeNames: names,
              ...(Object.keys(values).length ? { ExpressionAttributeValues: values } : {})
            } },
            { Put: { TableName: 'PreAuthorization', Item: record, ConditionExpression: 'attribute_not_exists(preauth_key)' } }
          ]
        }).promise();
        setCodes(previous => [...previous.filter(code => code.preauth_key !== old.preauth_key), record]
          .sort((a, b) => a.preauth_key.localeCompare(b.preauth_key)));
        savedRecord = record;
      } else if (old) {
        const dataExists = Object.prototype.hasOwnProperty.call(old, 'preauth_data');
        await dbClient.update({
          TableName: 'PreAuthorization',
          Key: { client_id: clientId, preauth_key: old.preauth_key },
          UpdateExpression: 'SET #data = :data',
          ConditionExpression: `attribute_exists(#key) AND ${dataExists ? '#data = :oldData' : 'attribute_not_exists(#data)'}`,
          ExpressionAttributeNames: { '#key': 'preauth_key', '#data': 'preauth_data' },
          ExpressionAttributeValues: {
            ':data': preauthData,
            ...(dataExists ? { ':oldData': old.preauth_data } : {})
          }
        }).promise();
        setCodes(previous => previous.map(code => code.preauth_key === old.preauth_key
          ? { ...code, preauth_data: preauthData } : code));
        savedRecord = { ...old, preauth_data: preauthData };
      } else {
        const record = {
          client_id: clientId, preauth_key: key, one_time_use: false,
          preauth_data: preauthData, used_at: new Date().toISOString(), used_by: []
        };
        await dbClient.put({
          TableName: 'PreAuthorization', Item: record,
          ConditionExpression: 'attribute_not_exists(preauth_key)'
        }).promise();
        setCodes(previous => [...previous, record].sort((a, b) => a.preauth_key.localeCompare(b.preauth_key)));
        savedRecord = record;
      }
      beginCode(savedRecord);
      setNotice({ severity: 'success', message: 'Authorization code saved.' });
    } catch (error) {
      console.error('Unable to save authorization code:', error);
      setNotice({
        severity: 'error',
        message: error.code === 'ConditionalCheckFailedException'
          ? 'This authorization code changed or was created elsewhere. Cancel your edits, then exit and reopen.'
          : `Unable to save authorization code: ${error.message || error}`
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const formBuilderClosed = async (saved, form) => {
    setShowFormBuilder(false);
    if (!saved || !form?.form_id) { return; }
    try {
      const result = await dbClient.get({
        TableName: 'Forms', Key: { client_id: clientId, form_id: form.form_id }, ConsistentRead: true
      }).promise();
      if (!result.Item || !isFormActive(result.Item)) {
        throw new Error('The new form was not saved as an active form.');
      }
      setForms(previous => [...previous.filter(item => item.form_id !== form.form_id), result.Item]
        .sort((a, b) => (a.form_name || a.form_id).localeCompare(b.form_name || b.form_id)));
      setAccountDraft(previous => previous ? { ...previous, formId: form.form_id } : previous);
    } catch (error) {
      console.error('Unable to use newly created form:', error);
      setNotice({ severity: 'error', message: `Unable to use the new form: ${error.message || error}` });
    }
  };

  return (
    <>
      <Dialog open fullWidth maxWidth="lg" PaperProps={{ style: { borderRadius: '30px', height: '90vh' } }}
        onClose={() => !saving && confirmDiscard(() => onClose(), codeDirty)}>
        <DialogTitle disableTypography>
          <Typography variant="h6" component="h2" style={{ fontWeight: 'bold' }}>
            Account Types and Authorization Codes
          </Typography>
        </DialogTitle>
        {notice && !accountDraft && (
          <Box mx={3} mb={2} style={{ flexShrink: 0, maxHeight: '25vh', overflowY: 'auto' }}>
            <Alert severity={notice.severity}>{notice.message}</Alert>
          </Box>
        )}
        <DialogContent className={classes.content}>
          {loading ? <CircularProgress size={24} /> : loaded && (
            <Box className={classes.columns}>
              <Box component="section" aria-label="Authorization codes" className={`${classes.column} ${classes.codeColumn}`}>
                <Typography variant="h6" style={{ flexShrink: 0 }}>Authorization Codes</Typography>
                {codes.length === 0 && <Typography variant="body2">No authorization codes configured.</Typography>}
                <List aria-label="Authorization code list" tabIndex={0} className={classes.codeList}>
                  {codes.map(code => (
                    <ListItem button key={code.preauth_key} disabled={saving}
                      selected={codeDraft?.original?.preauth_key === code.preauth_key}
                      aria-current={codeDraft?.original?.preauth_key === code.preauth_key ? 'true' : undefined}
                      onClick={() => {
                        if (codeDraft?.original?.preauth_key !== code.preauth_key) {
                          confirmDiscard(() => beginCode(code), codeDirty);
                        }
                      }}>
                      <ListItemText primary={code.preauth_key} />
                    </ListItem>
                  ))}
                </List>
              </Box>
              {codeDraft && <Box component="section" aria-label="Account types" tabIndex={0} className={`${classes.column} ${classes.accountColumn}`}>
                <Typography variant="h6" style={{ flexShrink: 0 }}>Account Types</Typography>
                {codeDraft && (
                  <Box mt={1} flexShrink={0}>
                    <Typography variant="subtitle1">{codeDraft.original ? 'Edit Authorization Code' : 'New Authorization Code'}</Typography>
                    <TextField id="authorization-code" fullWidth margin="dense" label="Authorization Code" value={codeDraft.key}
                      helperText="New and renamed codes are stored in lowercase."
                      onChange={event => setCodeDraft({ ...codeDraft, key: event.target.value })} />
                    {codeDraft.original && codeDraft.key.trim().toLowerCase() !== codeDraft.original.preauth_key.toLowerCase() &&
                      <Alert severity="warning">Changing the code invalidates previously shared codes and links. Uses already in progress may not be recorded.</Alert>}
                  </Box>
                )}
                <Box component="section" aria-label="Account type selections" tabIndex={0}
                  className={classes.accountList}>
                  {accounts.map(account => (
                    <Box key={account.account_type} display="flex" alignItems="center">
                        <FormControlLabel style={{ marginRight: 4 }} label={accountLabel(account)} control={
                          <Checkbox disabled={!codeDraft || saving} checked={!!codeDraft && codeDraft.accountTypes.includes(account.account_type)}
                            onChange={() => setCodeDraft({
                              ...codeDraft, accountTypes: toggleSelection(codeDraft.accountTypes, account.account_type)
                            })} />
                        } />
                      <IconButton disabled={saving} size="small" aria-label={`Edit ${accountLabel(account)}`} onClick={() => beginAccount(account)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  ))}
                  {codeDraft && codeDraft.accountTypes.filter(id => !accounts.some(account => account.account_type === id)).map(id => (
                        <FormControlLabel key={id} label={`${id} (not available)`} control={
                          <Checkbox checked onChange={() => setCodeDraft({
                            ...codeDraft, accountTypes: toggleSelection(codeDraft.accountTypes, id)
                          })} />
                        } />
                      ))}
                  {accounts.length === 0 && <Typography variant="body2">No account types configured.</Typography>}
                </Box>
              </Box>}
            </Box>
          )}
        </DialogContent>
        <DialogActions style={{ flexWrap: 'wrap' }}>
          {loaded && (
            <Button className={AVAClass.AVAButton} color="primary" disabled={saving}
              onClick={() => confirmDiscard(() => beginCode(null), codeDirty)}>New Authorization Code</Button>
          )}
          {codeDraft && (
            <>
              <Button className={AVAClass.AVAButton} color="primary" disabled={saving}
                onClick={() => beginAccount(null)}>New Account Type</Button>
              <Button className={AVAClass.AVAButton} color="primary" disabled={saving} onClick={() => {
                if (codeDraft.original && codeDraft.key.trim()
                  && codeDraft.key.trim().toLowerCase() !== codeDraft.original.preauth_key.toLowerCase()) {
                  setConfirmRename(true);
                } else {
                  saveCode();
                }
              }}>Save Authorization Code</Button>
              <Button className={AVAClass.AVAButton} disabled={saving}
                onClick={() => confirmDiscard(() => { setCodeDraft(null); setNotice(null); }, codeDirty)}>Cancel</Button>
            </>
          )}
          {!codeDraft && (
            <Button className={AVAClass.AVAButton} disabled={saving} onClick={() => onClose()}>Exit</Button>
          )}
        </DialogActions>
      </Dialog>
      {accountDraft && (
        <Dialog open fullWidth maxWidth="sm" PaperProps={{ style: { borderRadius: '30px' } }}
          onClose={() => !saving && confirmDiscard(() => { setAccountDraft(null); setNotice(null); }, true)}>
          <DialogTitle>{accountDraft.original ? 'Edit Account Type' : 'New Account Type'}</DialogTitle>
          <DialogContent>
            {notice && <Box mb={2}><Alert severity={notice.severity}>{notice.message}</Alert></Box>}
            <TextField id="account-type-description" fullWidth margin="dense" label="Description" value={accountDraft.description}
              onChange={event => setAccountDraft({ ...accountDraft, description: event.target.value })} />
            <TextField id="account-person-type" select fullWidth margin="dense" label="Person Type" value={accountDraft.personType}
              onChange={event => setAccountDraft({ ...accountDraft, personType: event.target.value })}>
              {['staff', 'family', 'core', 'guest'].map(type => <MenuItem key={type} value={type}>{PERSON_TYPE_LABELS[type]}</MenuItem>)}
            </TextField>
            <GroupAssignments
              currentValues={{ peopleRec: { groups: accountDraft.groupIds } }}
              reactData={{ groupObj: { adminHierarchy: groupHierarchy, publicGroups: {} } }}
              groupPicker={{
                accessibleIds: new Set(groups.map(group => group.id)),
                nonLeafIds: nonLeafGroupIds,
                unavailableIds: accountDraft.groupIds.filter(id => !groupHierarchy.some(group => group.id === id)),
                disabled: saving,
                onToggle: id => setAccountDraft(previous => ({
                  ...previous, groupIds: toggleGroupLeaf(previous.groupIds, id, groupHierarchy)
                }))
              }}
            />
            <Box>
              {groups.length === 0 && <Typography variant="body2">No accessible groups found.</Typography>}
            </Box>
            <TextField id="account-form" select fullWidth margin="dense" label="Form" value={accountDraft.formId}
              helperText="Choose a form to be used when creating an account with this account type."
              onChange={event => {
                if (event.target.value === createFormValue) {
                  setShowFormBuilder(true);
                } else {
                  setAccountDraft({ ...accountDraft, formId: event.target.value });
                }
              }}>
              <MenuItem value=""><em>Select a form</em></MenuItem>
              {accountDraft.formId && !forms.some(form => form.form_id === accountDraft.formId) &&
                <MenuItem value={accountDraft.formId} disabled>{accountDraft.formId} (inactive or unavailable)</MenuItem>}
              {forms.map(form => <MenuItem key={form.form_id} value={form.form_id}>{form.form_name || form.form_id}</MenuItem>)}
              <MenuItem value={createFormValue}><em>Create a new Form</em></MenuItem>
            </TextField>
          </DialogContent>
          <DialogActions style={{ flexWrap: 'wrap' }}>
            <Button className={AVAClass.AVAButton} disabled={saving} onClick={() => confirmDiscard(() => { setAccountDraft(null); setNotice(null); }, true)}>Cancel</Button>
            <Button className={AVAClass.AVAButton} color="primary" disabled={saving} onClick={saveAccount}>Save Account Type</Button>
          </DialogActions>
        </Dialog>
      )}
      {showFormBuilder && <FormBuilder directForm="new" onClose={formBuilderClosed} />}
      {confirmAction && (
        <AVAConfirm promptText="Discard your unsaved changes?" cancelText="Keep Editing" confirmText="Discard"
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => { const action = confirmAction; setConfirmAction(null); action(); }} />
      )}
      {confirmRename && (
        <AVAConfirm promptText="Changing this code invalidates previously shared codes and links. Uses already in progress may not be recorded. Continue?"
          cancelText="Keep Editing" confirmText="Change Code"
          onCancel={() => setConfirmRename(false)}
          onConfirm={() => { setConfirmRename(false); saveCode(); }} />
      )}
    </>
  );
}
