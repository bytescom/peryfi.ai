export const RESET_ROW_SUBTITLE = 'Reset ledger, clean app, or permanently delete your account';

export const BACKUP_NUDGE = {
  title: 'Back up your data',
  subtitle: 'Export an encrypted copy before resetting or deleting.',
};

export const RESET_LEDGER_COPY = {
  optionTitle: 'Reset Ledger',
  optionDescription: 'Delete all transactions, accounts, and budgets on this device.',
  scopeLabel: 'This device only',
  confirmTitle: 'Reset Ledger?',
  confirmDescription:
    'This deletes your transactions, accounts, and budgets from this device. Your categories and settings stay safe.',
  confirmButton: 'Reset Ledger',
  pendingLabel: 'Resetting ledger…',
  successTitle: 'Ledger Reset',
  successMessage: 'All transactions and accounts on this device have been cleared.',
  successButton: 'Done',
  errorTitle: 'Reset Failed',
  errorMessage: 'Could not reset ledger. Please try again.',
};

export const CLEAN_APP_COPY = {
  optionTitle: 'Full App Reset',
  optionDescription: 'Wipe all local data, sign out, and restart the app.',
  scopeLabel: 'This device · Signs out',
  confirmTitle: 'Reset Entire App?',
  confirmDescription:
    'This clears all local data and settings, signs you out, and restarts the welcome tour.',
  confirmButton: 'Reset App',
  pendingLabel: 'Resetting app…',
  successTitle: 'App Reset Complete',
  successMessage: 'All local data has been cleared.',
  successButton: 'Restart App',
  errorTitle: 'Reset Failed',
  errorMessage: 'Could not reset app. Please try again.',
};

export const DELETE_ACCOUNT_COPY = {
  optionTitle: 'Delete Account',
  optionDescription: 'Permanently delete your account and all cloud data.',
  scopeLabel: 'Cloud + this device',
  screenTitle: 'Delete Account',
  heroTitle: 'Delete your account?',
  heroBody:
    'This permanently deletes your cloud account and all synced data. You will be signed out on all devices.',
  pendingLabel: 'Deleting account…',
  successTitle: 'Account Deleted',
  successMessage: 'Your account and data have been permanently removed.',
  errorTitle: 'Deletion Failed',
  errorMessage: 'Could not delete your account. Please check your connection and try again.',
  confirmWord: 'DELETE',
  confirmButton: 'Delete Account',
};

export const DELETION_CONSEQUENCES = [
  'Your profile and account credentials',
  'All cloud-synced transactions, accounts, and budgets',
  'Receipt photos and uploaded attachments',
  'All local data on this device',
];

export const DELETION_STEPS = [
  'Open Settings',
  'Tap Data Management',
  'Choose Delete Account',
  `Type ${DELETE_ACCOUNT_COPY.confirmWord} and tap Delete Account`,
];
