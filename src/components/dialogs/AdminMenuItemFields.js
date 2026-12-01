import React from 'react';
import { TextField } from '@material-ui/core';
import { Autocomplete } from '@material-ui/lab';

export const ADMIN_MENU_ACTIONS = [
  { id: 'switch_to_my_profile', label: 'Switch to My Profile' },
  { id: 'reload_profile', label: 'Reload Current Profile' },
  { id: 'manage_password', label: 'Manage Password' },
  { id: 'manage_subscription', label: 'Manage Subscription' },
  { id: 'switch_account', label: 'Switch Account' },
  { id: 'switch_client', label: 'Switch Client' },
  { id: 'create_account', label: 'Create Account' },
  { id: 'register_session', label: 'Register for Another Session' },
  { id: 'quick_search', label: 'Quick Search' },
  { id: 'edit_favorites', label: 'Edit / Stop Editing Favorites' },
  { id: 'toggle_ui_mode', label: 'Use Accessibility / Tile Mode' },
  { id: 'toggle_notifications', label: 'Enable / Disable Alert Notifications' },
  { id: 'install', label: 'Install to Home Screen' },
  { id: 'sign_out', label: 'Sign Out' },
  { id: 'restart', label: 'Restart AVA' },
  { id: 'use_beta', label: 'Use Beta Version' },
  { id: 'use_public', label: 'Use Public Version' },
];

export function validateAdminMenuAction(accountClass, action) {
  if (!['master', 'support', 'admin'].includes(accountClass)) {
    throw new Error('Only administrative accounts can create Admin items.');
  }
  if (!ADMIN_MENU_ACTIONS.some(option => option.id === action)) {
    throw new Error('Please select an administration action.');
  }
  return action;
}

export default function AdminMenuItemFields({ value, onChange, disabled }) {
  return (
    <Autocomplete
      options={ADMIN_MENU_ACTIONS}
      value={ADMIN_MENU_ACTIONS.find(option => option.id === value) || null}
      getOptionLabel={option => option.label}
      getOptionSelected={(a, b) => a.id === b.id}
      onChange={(event, option) => onChange(option ? option.id : '')}
      disabled={disabled}
      renderInput={params => <TextField {...params} label='Administration action' margin='dense'
        helperText='The action is available only when its normal administration-menu conditions are met.' />}
    />
  );
}
