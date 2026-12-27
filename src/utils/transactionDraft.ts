import { vaultGet, vaultSet, vaultDelete } from '../lib/security/vault';

const DRAFT_KEY = 'peryfi_transaction_editor_draft_v1';
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface TransactionDraft {
  amount: string;
  txType: 'expense' | 'income' | 'transfer';
  selectedCategoryId: string | null;
  selectedAccountId: string | null;
  destinationAccountId?: string | null;
  dateStr: string;
  notes: string;
  merchantName: string;
  savedAt: number;
}

/**
 * Saves in-progress transaction draft so unexpected app exits/crashes
 * never lose the user's half-entered data.
 */
export async function saveTransactionDraft(
  draft: Omit<TransactionDraft, 'savedAt'>
): Promise<void> {
  try {
    // If user cleared all inputs, remove the persisted draft
    if (!draft.amount && !draft.notes && !draft.merchantName) {
      await clearTransactionDraft();
      return;
    }
    const payload: TransactionDraft = {
      ...draft,
      savedAt: Date.now(),
    };
    await vaultSet(DRAFT_KEY, JSON.stringify(payload));
  } catch {
    // Non-critical, fails silently
  }
}

/**
 * Retrieves uncommitted transaction draft if it is recent (< 24h).
 */
export async function loadTransactionDraft(): Promise<TransactionDraft | null> {
  try {
    const raw = await vaultGet(DRAFT_KEY);
    if (!raw) return null;
    const parsed: TransactionDraft = JSON.parse(raw);
    if (!parsed || !parsed.savedAt) return null;
    if (Date.now() - parsed.savedAt > DRAFT_MAX_AGE_MS) {
      await clearTransactionDraft();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Clears the draft after successful transaction save or explicit discard.
 */
export async function clearTransactionDraft(): Promise<void> {
  try {
    await vaultDelete(DRAFT_KEY);
  } catch {
    // Non-critical
  }
}
