import { Theme } from '@/constants/theme';
import type { StateCreator } from 'zustand';
import { createAccount, getAccountById, getAccounts, updateAccount } from '../../db/queries/accounts';
import {
  getSetting,
  getSettings,
  setBaseCurrencySetting,
  setCurrency,
  setCycleStartDay,
  setSetting,
} from '../../db/queries/settings';
import type { AccountType } from '../../db/types';
import { setOnboardingCompleted } from '../../utils/onboardingStorage';
import { scheduleBackgroundSync } from '../../utils/syncScheduler';
import type { FinanceState } from '../financeState';

export interface OnboardingAccount {
  name: string;
  balance: number;
  type?: AccountType;
  color?: string;
  icon?: string;
}

export interface SettingsSlice {
  currencyCode: string;
  baseCurrencyCode: string;
  locale: string;
  exchangeRate: number;
  exchangeRateDate: string;
  isCustomRate: boolean;
  userName: string;
  avatarId: string;
  customAvatarUri: string | null;
  onboarded: boolean;
  cycleStartDay: number;
  reloadSettings: () => Promise<void>;
  saveCurrency: (
    code: string,
    options?: { exchangeRate?: number; exchangeRateDate?: string; isCustomRate?: boolean }
  ) => Promise<void>;
  setBaseCurrency: (code: string) => Promise<void>;
  saveUserName: (name: string) => Promise<void>;
  saveAvatarId: (avatarId: string) => Promise<void>;
  saveCustomAvatarUri: (uri: string | null) => Promise<void>;
  saveCycleStartDay: (day: number) => Promise<void>;
  finishOnboarding: (input: { currency: string; accounts?: OnboardingAccount[]; userName?: string }) => Promise<void>;
  resetOnboarding: () => Promise<void>;
}

export const createSettingsSlice: StateCreator<FinanceState, [], [], SettingsSlice> = (set, get) => ({
  currencyCode: 'INR',
  baseCurrencyCode: 'INR',
  locale: 'en-IN',
  exchangeRate: 1.0,
  exchangeRateDate: '',
  isCustomRate: false,
  userName: '',
  avatarId: 'avatar_00',
  customAvatarUri: null,
  onboarded: false,
  cycleStartDay: 1,

  reloadSettings: async () => {
    const settings = await getSettings();
    set({
      currencyCode: settings.currency,
      baseCurrencyCode: settings.baseCurrency,
      locale: settings.locale,
      exchangeRate: settings.exchangeRate,
      exchangeRateDate: settings.exchangeRateDate,
      isCustomRate: settings.isCustomRate,
      userName: settings.userName || '',
      avatarId: settings.avatarId || 'avatar_00',
      customAvatarUri: settings.customAvatarUri || null,
      onboarded: settings.onboarded,
      cycleStartDay: settings.cycleStartDay,
    });
  },

  saveCycleStartDay: async (day: number) => {
    const clamped = await setCycleStartDay(day);
    set({ cycleStartDay: clamped });
    await get().loadData();
    scheduleBackgroundSync();
  },

  saveCurrency: async (code, options) => {
    const settings = await setCurrency(code, options);
    set({
      currencyCode: settings.currency,
      baseCurrencyCode: settings.baseCurrency,
      locale: settings.locale,
      exchangeRate: settings.exchangeRate,
      exchangeRateDate: settings.exchangeRateDate,
      isCustomRate: settings.isCustomRate,
      userName: settings.userName || '',
      avatarId: settings.avatarId || 'avatar_00',
      customAvatarUri: settings.customAvatarUri || null,
      onboarded: settings.onboarded,
    });
    await get().loadData();
    scheduleBackgroundSync();
  },

  setBaseCurrency: async (code) => {
    await setBaseCurrencySetting(code);
    await get().reloadSettings();
    await get().loadData();
    scheduleBackgroundSync();
  },

  saveUserName: async (name) => {
    const nowIso = new Date().toISOString();
    await setSetting('user_name', name.trim());
    await setSetting('user_settings_updated_at', nowIso);
    // Mark the name as user-chosen so auth refreshes stop overwriting it with the
    // Google account's metadata name (see supabase.ts auth-state handler).
    await setSetting('user_name_custom', '1');
    set({ userName: name.trim() });
    scheduleBackgroundSync();
  },

  saveAvatarId: async (avatarId) => {
    await setSetting('user_avatar', avatarId);
    set({ avatarId });
  },

  saveCustomAvatarUri: async (uri) => {
    if (uri) {
      await setSetting('custom_avatar_uri', uri);
    } else {
      await setSetting('custom_avatar_uri', '');
    }
    set({ customAvatarUri: uri });
  },

  finishOnboarding: async ({ currency, accounts = [], userName }) => {
    const named = (accounts || [])
      .map((account) => ({ ...account, name: account.name.trim() }))
      .filter((account) => account.name);

    await setBaseCurrencySetting(currency);
    await setCurrency(currency, { exchangeRate: 1.0 });

    if (named.length > 0) {
      const primary = named[0];
      const accountType = primary.type || 'cash';
      const color = primary.color || Theme.colors.accent;
      const icon = primary.icon || 'wallet';

    const existingId = await getSetting('onboarding_account_id');
    if (existingId) {
      const existing = await getAccountById(existingId);
      if (existing) {
        await updateAccount(existingId, {
          name: primary.name,
          type: accountType,
          initialBalance: primary.balance,
          currency,
          color,
          icon,
        });
      } else {
        const id = await createAccount({
          name: primary.name,
          type: accountType,
          initialBalance: primary.balance,
          currency,
          color,
          icon,
        });
        await setSetting('onboarding_account_id', id);
      }
    } else {
      const existingAccounts = await getAccounts({ includeArchived: true });
      const matched = existingAccounts.find(
        (a) => a.name.toLowerCase() === primary.name.toLowerCase()
      );
      if (matched) {
        await updateAccount(matched.id, {
          name: primary.name,
          type: accountType,
          initialBalance: primary.balance,
          currency,
          color,
          icon,
        });
        await setSetting('onboarding_account_id', matched.id);
      } else if (existingAccounts.length > 0) {
        const first = existingAccounts[0];
        await updateAccount(first.id, {
          name: primary.name,
          type: accountType,
          initialBalance: primary.balance,
          currency,
          color,
          icon,
        });
        await setSetting('onboarding_account_id', first.id);
      } else {
        const id = await createAccount({
          name: primary.name,
          type: accountType,
          initialBalance: primary.balance,
          currency,
          color,
          icon,
        });
        await setSetting('onboarding_account_id', id);
      }
    }
  }

  if (userName !== undefined) {
      await setSetting('user_name', userName.trim());
      // A non-empty onboarding name is an explicit user choice — protect it from
      // being replaced by the Google metadata name on sign-in.
      if (userName.trim()) {
        await setSetting('user_name_custom', '1');
      }
    }
    const nowIso = new Date().toISOString();
    await setSetting('user_settings_updated_at', nowIso);
    await setSetting('onboarded', '1');
    await setSetting('onboarding_completed', '1');
    await setOnboardingCompleted(true);
    set({
      onboarded: true,
      currencyCode: currency,
      baseCurrencyCode: currency,
      exchangeRate: 1.0,
      userName: userName?.trim() || '',
    });
    await get().loadData();
  },

  resetOnboarding: async () => {
    await setSetting('onboarded', '0');
    await setSetting('onboarding_completed', '0');
    await setOnboardingCompleted(false);
    set({ onboarded: false });
  },
});
