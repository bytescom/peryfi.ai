import { Platform } from 'react-native';
import { expoDb, DEFAULT_CATEGORIES, generateUUID } from '../db/client';
import { localDateISO } from './dates';
import { setOnboardingCompleted } from './onboardingStorage';
import { vaultDelete } from '../lib/security/vault';
import { clearPin } from '../lib/security/appLock';
import { clearSyncWatermarks } from './syncManager';
import { signOut, getAuthSession } from '../lib/supabase';
import { useFinanceStore } from '../stores/useFinanceStore';
import { useAuthStore } from '../stores/authStore';
import { setActiveCurrency, setBaseCurrency } from './currencyPreference';

export const FRESH_START_CLEANED_FLAG = 'peryfi_fresh_start_cleaned_v2';

/**
 * Completely resets all local ledger data, settings, accounts, transactions,
 * categories, secure vault keys, and user sessions.
 * Restores the app into a pristine first-install state so it can cleanly run
 * through Intro & Onboarding.
 */
export async function resetAppToFreshState(): Promise<void> {
  // 1. Wipe SQLite tables
  try {
    expoDb.withTransactionSync(() => {
      expoDb.runSync('DELETE FROM transactions');
      expoDb.runSync('DELETE FROM budgets');
      expoDb.runSync('DELETE FROM goals');
      expoDb.runSync('DELETE FROM recurring_rules');
      expoDb.runSync('DELETE FROM loans');
      expoDb.runSync('DELETE FROM activity_log');
      expoDb.runSync('DELETE FROM attachments');
      expoDb.runSync('DELETE FROM accounts');
      expoDb.runSync('DELETE FROM settings');

      // Re-insert pristine default settings
      expoDb.runSync(`INSERT INTO settings (key, value) VALUES ('currency', 'INR')`);
      expoDb.runSync(`INSERT INTO settings (key, value) VALUES ('base_currency', 'INR')`);
      expoDb.runSync(`INSERT INTO settings (key, value) VALUES ('locale', 'en-IN')`);
      expoDb.runSync(`INSERT INTO settings (key, value) VALUES ('exchange_rate', '1.0')`);
      expoDb.runSync(`INSERT INTO settings (key, value) VALUES ('onboarded', '0')`);
      expoDb.runSync(`INSERT INTO settings (key, value) VALUES ('onboarding_completed', '0')`);
      expoDb.runSync(`INSERT INTO settings (key, value) VALUES ('theme', 'light')`);
    });
  } catch (err) {
    console.warn('Error clearing SQLite tables during fresh reset:', err);
  }

  // 2. Ensure default categories exist and are active
  try {
    const now = localDateISO();
    const existing = expoDb.getAllSync<{ id: string }>('SELECT id FROM categories WHERE deleted_at IS NULL');
    if (!existing || existing.length === 0) {
      for (const cat of DEFAULT_CATEGORIES) {
        // 'pending_insert' — freshly seeded defaults must be pushed to the cloud on the
        // first sync, otherwise transactions/budgets referencing them fail Supabase RLS.
        expoDb.runSync(
          `INSERT INTO categories (id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
           VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?, 'pending_insert')`,
          [generateUUID(), cat.name, cat.type, cat.icon, cat.color, now, now]
        );
      }
    }
  } catch (err) {
    console.warn('Error re-seeding default categories during fresh reset:', err);
  }

  // 3. Reset currency preference in memory
  try {
    setActiveCurrency('INR', 1.0, localDateISO().slice(0, 10), false, 'INR');
    setBaseCurrency('INR');
  } catch {}

  // 4. Clear vault / secure storage onboarding flags & lock PIN
  try {
    await setOnboardingCompleted(false);
    await vaultDelete('peryfi_onboarding_completed_v1');
    await vaultDelete('fiscally_onboarding_completed_v1');
    await vaultDelete('peryfi_active_currency');
    await vaultDelete('peryfi_base_currency');
    await clearPin();
  } catch (err) {
    console.warn('Error clearing vault storage during fresh reset:', err);
  }

  // 5. Clear web localStorage fallback if running in browser
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem('peryfi_web_db_v2');
      window.localStorage.removeItem('fiscally_web_db_v2');
      window.localStorage.removeItem('peryfi_onboarding_completed_v1');
      window.localStorage.removeItem('fiscally_onboarding_completed_v1');
      window.localStorage.removeItem('peryfi_active_currency');
      window.localStorage.removeItem('peryfi_base_currency');
    } catch {}
  }

  // 6. Clear sync watermarks
  try {
    clearSyncWatermarks(expoDb);
  } catch {}

  // 7. Sign out of Supabase if active
  try {
    const session = await getAuthSession();
    if (session?.user) {
      await signOut();
    }
  } catch (authErr) {
    console.warn('Sign out during fresh reset:', authErr);
  }

  // 8. Reset Zustand finance store
  try {
    useFinanceStore.getState().resetStore();
    useFinanceStore.setState({
      currencyCode: 'INR',
      baseCurrencyCode: 'INR',
      locale: 'en-IN',
      exchangeRate: 1.0,
      userName: '',
      avatarId: 'avatar_00',
      customAvatarUri: null,
      onboarded: false,
    });
  } catch {}
}

/**
 * Triggered when this device detects that the authenticated cloud account was
 * permanently deleted or session revoked from another device.
 * Wipes local data, resets stores, and sets auth status to unauthenticated (redirecting to onboarding).
 */
export async function handleRemoteAccountDeletion(): Promise<void> {
  console.warn('Account deleted remotely: purging local data and signing out.');
  await resetAppToFreshState();
  try {
    useAuthStore.setState({
      status: 'unauthenticated',
      user: null,
      session: null,
      error: 'Your account was deleted from another device. All local data has been cleared.',
    });
  } catch (err) {
    console.warn('useAuthStore reset error:', err);
  }
  try {
    useFinanceStore.getState().resetStore();
  } catch {}
}
