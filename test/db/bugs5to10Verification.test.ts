import fs from 'fs';
import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { getPreferences, setPreference } from '../../src/db/queries/preferences';
import { createAccount, getAccounts } from '../../src/db/queries/accounts';
import { createTransaction, getTransactions } from '../../src/db/queries/transactions';
import { Theme } from '../../src/constants/theme';

describe('Bugs 5, 6, 8, 9, 10: Verification Test Suite', () => {
  let db: ReturnType<typeof createMemoryDb>;

  beforeEach(() => {
    db = createMemoryDb();
    runMigrations(db);
  });

  describe('Bug 5 — Appearance & Theme Settings Simplification', () => {
    it('stores and updates animations preference reliably', async () => {
      // Default animations is enabled
      const initial = await getPreferences(db);
      expect(initial.animations).toBe(true);

      // Disable animations
      const updated = await setPreference('animations', '0', db);
      expect(updated.animations).toBe(false);

      // Re-enable animations
      const reEnabled = await setPreference('animations', '1', db);
      expect(reEnabled.animations).toBe(true);
    });

    it('ThemeSettingsScreen does not contain developer debug strings (e.g. WCAG contrast or raw scale text)', () => {
      const code = fs.readFileSync('src/features/settings/screens/ThemeSettingsScreen.tsx', 'utf8');
      expect(code).not.toContain('contrastSummary()');
      expect(code).not.toContain('fontScaleMessage(');
      expect(code).not.toContain('WCAG AA contrast');
      expect(code).toContain('Appearance & Theme');
      expect(code).toContain('Light Sage');
      expect(code).toContain('Fluid Motion');
      expect(code).toContain('Typography & Text Scale');
    });
  });

  describe('Bug 6 — Transaction and Rules Options Clarity', () => {
    it('stores and toggles default transaction type preference between expense and income', async () => {
      const initial = await getPreferences(db);
      expect(initial.defaultType).toBe('expense');

      // Set to income
      const incomePref = await setPreference('default_transaction_type', 'income', db);
      expect(incomePref.defaultType).toBe('income');

      // Set back to expense
      const expensePref = await setPreference('default_transaction_type', 'expense', db);
      expect(expensePref.defaultType).toBe('expense');
    });

    it('TransactionSettingsScreen provides clear user-facing descriptions and links to scheduled rules', () => {
      const code = fs.readFileSync('src/features/settings/screens/TransactionSettingsScreen.tsx', 'utf8');
      expect(code).toContain('Default Quick-Add Mode');
      expect(code).toContain('Expense (Recommended)');
      expect(code).toContain('Income');
      expect(code).toContain('Recurring Rules & Subscriptions');
      expect(code).toContain("router.push('/scheduled')");
      expect(code).toContain('How Scheduled Rules Work');
    });
  });

  describe('Bug 8 — Cloud Sync and Offline Mode Redirection', () => {
    it('verifies that Settings routes Cloud Sync to /settings/sync', () => {
      const settingsCode = fs.readFileSync('src/features/settings/screens/SettingsScreen.tsx', 'utf8');
      expect(settingsCode).toContain("id: 'sync'");
      expect(settingsCode).toContain("href: '/settings/sync'");
    });

    it('verifies that Backup routes Cloud Sync to /settings/sync', () => {
      const backupCode = fs.readFileSync('src/features/settings/screens/BackupScreen.tsx', 'utf8');
      expect(backupCode).toContain("router.push('/settings/sync')");
      expect(backupCode).not.toContain("router.push('/profile')");
    });

    it('verifies that Dashboard SyncModal routes to /settings/sync', () => {
      const dashboardCode = fs.readFileSync('src/features/dashboard/screens/DashboardScreen.tsx', 'utf8');
      expect(dashboardCode).toContain("router.push('/settings/sync')");
    });
  });

  describe('Bug 9 — Modern Backup UI and Dedicated Data Management Flows', () => {
    it('BackupScreen uses the modern card layout with secure export/import and passphrase eye toggle', () => {
      const backupCode = fs.readFileSync('src/features/settings/screens/BackupScreen.tsx', 'utf8');
      expect(backupCode).toContain('Manual Snapshots');
      expect(backupCode).toContain('Encryption Passphrase');
      expect(backupCode).toContain('Export Encrypted JSON');
      expect(backupCode).toContain('Export Plain JSON');
      expect(backupCode).toContain('Export CSV Spreadsheet');
      expect(backupCode).toContain('Import Backup File');
    });

    it('SettingsScreen opens the dedicated Data Management screen without stacked modals', () => {
      const settingsCode = fs.readFileSync('src/features/settings/screens/SettingsScreen.tsx', 'utf8');
      expect(settingsCode).toContain("router.push('/settings/data-management' as Href)");
      expect(settingsCode).not.toContain('isOptionsModalOpen');
      expect(settingsCode).not.toContain('<ActionModal');
      expect(fs.existsSync('src/app/settings/data-management.tsx')).toBe(true);
      expect(fs.existsSync('src/app/settings/delete-account.tsx')).toBe(true);
    });

    it('Data Management provides guarded local flows and full-screen account verification', () => {
      const dataCode = fs.readFileSync(
        'src/features/settings/screens/DataManagementScreen.tsx',
        'utf8'
      );
      const deleteCode = fs.readFileSync(
        'src/features/settings/screens/DeleteAccountScreen.tsx',
        'utf8'
      );

      expect(dataCode).toContain("openAction('reset')");
      expect(dataCode).toContain("openAction('clean')");
      expect(dataCode).toContain('closeOnAction={false}');
      expect(dataCode).toContain("setFlowState('pending')");
      expect(dataCode).toContain("setFlowState('success')");
      expect(dataCode).toContain("setFlowState('error')");
      expect(deleteCode).toContain('checkInternetConnectivity()');
      expect(deleteCode).toContain('DELETE_ACCOUNT_COPY.confirmWord');
      expect(deleteCode).toContain('deleteUserAccountAndCloudData()');
      expect(deleteCode).toContain("flow === 'success'");
      expect(deleteCode).toContain("flow === 'error'");
    });
  });

  describe('Bug 10 — Standardized Screen Title Font Sizes and Alignment', () => {
    it('standardizes PageHeader to centered with fontSize 24', () => {
      const designCode = fs.readFileSync('src/components/design.tsx', 'utf8');
      expect(designCode).toContain('fontSize: 24');
      expect(designCode).toContain("textAlign: 'center'");
      expect(designCode).toContain('pageHeaderRight: {');
    });

    it('standardizes SettingsPage header to centered and fontSize 24', () => {
      const settingsPageCode = fs.readFileSync('src/features/settings/components/SettingsPage.tsx', 'utf8');
      expect(settingsPageCode).toContain('fontSize: 24');
      expect(settingsPageCode).toContain("textAlign: 'center'");
    });

    it('standardizes top-level tab screens to centered and fontSize 24', () => {
      const transactionsCode = fs.readFileSync('src/features/transactions/screens/TransactionsScreen.tsx', 'utf8');
      const budgetsCode = fs.readFileSync('src/features/analytics/components/BudgetsTab.tsx', 'utf8');
      const moreCode = fs.readFileSync('src/features/settings/screens/MoreHubScreen.tsx', 'utf8');

      expect(transactionsCode).toContain('fontSize: 24');
      expect(transactionsCode).toContain("textAlign: 'center'");
      expect(budgetsCode).toContain('fontSize: 24');
      expect(budgetsCode).toContain("textAlign: 'center'");
      expect(moreCode).toContain('fontSize: 24');
      expect(moreCode).toContain("textAlign: 'center'");
    });

    it('standardizes detail sub-screens to fontSize 24 and centered', () => {
      const accountsCode = fs.readFileSync('src/features/accounts/screens/AccountsScreen.tsx', 'utf8');
      const goalsCode = fs.readFileSync('src/features/goals/screens/GoalsScreen.tsx', 'utf8');
      const settingsCode = fs.readFileSync('src/features/settings/screens/SettingsScreen.tsx', 'utf8');

      expect(accountsCode).toContain('fontSize: 24');
      expect(accountsCode).toContain("textAlign: 'center'");
      expect(goalsCode).toContain('fontSize: 24');
      expect(goalsCode).toContain("textAlign: 'center'");
      expect(settingsCode).toContain('<GlassHeader');
    });
  });
});

