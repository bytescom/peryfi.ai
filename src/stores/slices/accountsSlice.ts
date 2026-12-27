import type { StateCreator } from 'zustand';
import {
  archiveAccount,
  createAccount,
  getAccounts,
  unarchiveAccount,
  updateAccount,
  type AccountInput,
} from '../../db/queries/accounts';
import type { Account } from '../../db/types';
import { recordActivity } from '../../utils/activityLog';
import type { FinanceState } from '../financeState';

export interface AccountsSlice {
  accounts: Account[];
  reloadAccounts: () => Promise<void>;
  addAccount: (input: AccountInput) => Promise<string>;
  editAccount: (id: string, input: Partial<AccountInput>) => Promise<void>;
  archiveAccount: (id: string) => Promise<void>;
  restoreAccount: (id: string) => Promise<void>;
}

export const createAccountsSlice: StateCreator<FinanceState, [], [], AccountsSlice> = (set, get) => ({
  accounts: [],

  reloadAccounts: async () => {
    // Reads must stay reads. Duplicate cleanup is a write and already runs once at startup
    // (`initDatabase`), so running it on every reload just added writes to a hot read path.
    const accounts = await getAccounts();
    set({ accounts });
  },

  addAccount: async (input) => {
    const id = await createAccount({ ...input, currency: get().currencyCode });
    await get().refreshAfterMutation();
    recordActivity('Added an account', input.name);
    return id;
  },

  editAccount: async (id, input) => {
    await updateAccount(id, input);
    await get().refreshAfterMutation();
    recordActivity('Updated an account', input.name);
  },

  archiveAccount: async (id) => {
    const existing = get().accounts.find((account) => account.id === id);
    await archiveAccount(id);
    await get().refreshAfterMutation();
    recordActivity('Archived an account', existing?.name);
  },

  restoreAccount: async (id) => {
    await unarchiveAccount(id);
    await get().refreshAfterMutation();
    recordActivity('Restored an account');
  },
});
