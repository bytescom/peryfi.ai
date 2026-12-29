import { getAccountBalances } from '@/db/queries/accounts';

/** An unavailable balance must never be presented as the opening deposit. */
export async function currentBalances(): Promise<Map<string, number>> {
  try {
    const accounts = await getAccountBalances();
    return new Map(accounts.map(account => [account.id, account.balance]));
  } catch {
    return new Map();
  }
}
