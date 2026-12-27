import {
  saveTransactionDraft,
  loadTransactionDraft,
  clearTransactionDraft,
} from '../../src/utils/transactionDraft';
import { vaultGet, vaultSet, vaultDelete } from '../../src/lib/security/vault';

jest.mock('../../src/lib/security/vault', () => {
  const store = new Map<string, string>();
  return {
    vaultGet: jest.fn(async (key: string) => store.get(key) ?? null),
    vaultSet: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    vaultDelete: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

describe('transactionDraft autosave utility', () => {
  beforeEach(async () => {
    await clearTransactionDraft();
    jest.clearAllMocks();
  });

  it('saves an in-progress draft to the vault', async () => {
    await saveTransactionDraft({
      amount: '450.00',
      txType: 'expense',
      selectedCategoryId: 'cat-1',
      selectedAccountId: 'acc-1',
      dateStr: '2026-10-27',
      notes: 'Coffee with team',
      merchantName: 'Starbucks',
    });

    const draft = await loadTransactionDraft();
    expect(draft).not.toBeNull();
    expect(draft?.amount).toBe('450.00');
    expect(draft?.notes).toBe('Coffee with team');
    expect(draft?.merchantName).toBe('Starbucks');
    expect(draft?.txType).toBe('expense');
  });

  it('ignores empty drafts when no amount, notes, or merchant are provided', async () => {
    await saveTransactionDraft({
      amount: '',
      txType: 'expense',
      selectedCategoryId: null,
      selectedAccountId: null,
      dateStr: '2026-10-27',
      notes: '',
      merchantName: '',
    });

    expect(vaultSet).not.toHaveBeenCalled();
    const draft = await loadTransactionDraft();
    expect(draft).toBeNull();
  });

  it('clears draft upon request', async () => {
    await saveTransactionDraft({
      amount: '120.00',
      txType: 'income',
      selectedCategoryId: 'cat-2',
      selectedAccountId: 'acc-1',
      dateStr: '2026-10-27',
      notes: 'Freelance work',
      merchantName: 'Client Co',
    });

    await clearTransactionDraft();
    const draft = await loadTransactionDraft();
    expect(draft).toBeNull();
  });

  it('deletes existing draft if user erases all fields', async () => {
    await saveTransactionDraft({
      amount: '50.00',
      txType: 'expense',
      selectedCategoryId: null,
      selectedAccountId: null,
      dateStr: '2026-10-27',
      notes: 'Coffee',
      merchantName: 'Cafe',
    });

    expect(await loadTransactionDraft()).not.toBeNull();

    // User clears all text
    await saveTransactionDraft({
      amount: '',
      txType: 'expense',
      selectedCategoryId: null,
      selectedAccountId: null,
      dateStr: '2026-10-27',
      notes: '',
      merchantName: '',
    });

    expect(await loadTransactionDraft()).toBeNull();
  });
});
