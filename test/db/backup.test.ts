import { setActiveUserId, clearActiveLedger } from '../../src/db/queries/activeUser';
import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { createAccount } from '../../src/db/queries/accounts';
import { exportBackup, importBackup, openBackup, sealBackup, transactionsToCsv } from '../../src/db/queries/backup';
import { createTransaction } from '../../src/db/queries/transactions';

describe('backup', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
  });

  it('isolates backups, restores and ledger resets on shared devices', async () => {
    setActiveUserId('first', db);
    await createAccount({ name: 'Private', type: 'cash', initialBalance: 1 }, db);
    const first = exportBackup(db);
    setActiveUserId('second', db);
    await createAccount({ name: 'Second', type: 'cash', initialBalance: 2 }, db);
    expect(exportBackup(db).tables.accounts.map(a => a.name)).toEqual(['Second']);
    expect(() => importBackup(first, db)).toThrow('different account');
    expect(exportBackup(db).tables.accounts.map(a => a.name)).toEqual(['Second']);
    clearActiveLedger(db);
    setActiveUserId('first', db);
    expect(exportBackup(db).tables.accounts.map(a => a.name)).toEqual(['Private']);
  });

  it('restores accounts and transactions from JSON', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 50 }, db);
    await createTransaction(
      { accountId, type: 'expense', amount: 12.5, date: '2026-10-02T12:00:00', merchant: 'Cafe', note: 'Tea' },
      db
    );
    const file = exportBackup(db, '2026-10-03T00:00:00.000Z');
    db.reset();
    runMigrations(db);
    importBackup(file, db);
    const accounts = db.getAllSync<{ name: string }>('SELECT name FROM accounts');
    expect(accounts.map((row) => row.name)).toContain('Cash');
    const csv = transactionsToCsv(db);
    expect(csv.split('\n')[0]).toBe('date,type,amount,account,category,merchant,note');
    expect(csv).toContain('12.50');
    expect(csv).toContain('Cafe');
  });

  it('opens an encrypted backup only with the passphrase', async () => {
    const file = exportBackup(db, '2026-10-03T00:00:00.000Z');
    const sealed = await sealBackup(file, 'secret', 2);
    expect(JSON.parse(sealed).encrypted).toBe(true);
    expect((await openBackup(sealed, 'secret')).app).toBe('peryfi');
    await expect(openBackup(sealed, 'nope')).rejects.toThrow('Wrong passphrase');
    await expect(openBackup(sealed)).rejects.toThrow('This backup needs a passphrase');
  });

  it('rejects invalid backup schema or malformed files', async () => {
    await expect(openBackup('not valid json {')).rejects.toThrow('This file is not a peryfi.ai backup');
    expect(() => importBackup({ app: 'other' as any, version: 1, exportedAt: '', tables: {} }, db)).toThrow(
      'This file is not a peryfi.ai backup'
    );
    expect(() => importBackup({ app: 'peryfi', version: 99 as any, exportedAt: '', tables: {} }, db)).toThrow(
      'This file is not a peryfi.ai backup'
    );
  });

  it('rejects rows with non-finite money values in every table', () => {
    const budgetRow = { id: 'b1', user_id: null, category_id: null, month: '2026-10', limit_paise: 'NaN!', created_at: '', updated_at: '' };
    const goalRow = { id: 'g1', user_id: null, name: 'Car', target_paise: {}, saved_paise: 100, created_at: '', updated_at: '' };
    const loanRow = { id: 'l1', user_id: null, direction: 'owed_to_user', name: 'Sam', amount: Infinity, created_at: '', updated_at: '' };
    const before = db.getAllSync<{ count: number }>(
      "SELECT (SELECT COUNT(*) FROM budgets) + (SELECT COUNT(*) FROM goals) + (SELECT COUNT(*) FROM loans) AS count"
    )[0].count;

    importBackup(
      {
        app: 'peryfi',
        version: 1,
        exportedAt: '2026-10-27T00:00:00.000Z',
        tables: {
          accounts: [],
          categories: [],
          transactions: [],
          budgets: [budgetRow],
          goals: [goalRow],
          loans: [loanRow],
        },
      },
      db
    );

    const after = db.getAllSync<{ count: number }>(
      "SELECT (SELECT COUNT(*) FROM budgets) + (SELECT COUNT(*) FROM goals) + (SELECT COUNT(*) FROM loans) AS count"
    )[0].count;
    expect(after).toBe(before);
  });

  it('rounds finite but fractional money values to integer paise on import', () => {
    importBackup(
      {
        app: 'peryfi',
        version: 1,
        exportedAt: '2026-10-27T00:00:00.000Z',
        tables: {
          accounts: [],
          categories: [],
          transactions: [],
          budgets: [
            { id: 'b2', user_id: null, category_id: null, month: '2026-11', limit_paise: 5000.7, created_at: '', updated_at: '' },
          ],
          goals: [],
          loans: [],
        },
      },
      db
    );
    const stored = db.getAllSync<{ limit_paise: number }>('SELECT limit_paise FROM budgets WHERE id = ?', ['b2']);
    expect(stored[0]?.limit_paise).toBe(5001);
  });
});
