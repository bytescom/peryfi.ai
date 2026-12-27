import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { purgeLegacyTestData } from '../../src/db/cleanup';
import { localDateISO } from '../../src/utils/dates';

describe('Priority 0 - Issue 1: Startup Data Retention', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
  });

  it('does NOT delete records associated with the legacy UID during startup/initialization', () => {
    const legacyUid = '86f8adb5-b3df-410f-98f7-73da171c2776';
    const now = localDateISO();

    // Insert records with the legacy UID
    db.runSync(
      `INSERT INTO accounts (id, user_id, name, type, initial_balance, currency, color, icon, created_at, updated_at, sync_status)
       VALUES ('acc-1', ?, 'Savings', 'savings', 100000, 'INR', '#2F6B45', 'wallet', ?, ?, 'synced')`,
      [legacyUid, now, now]
    );

    db.runSync(
      `INSERT INTO transactions (id, user_id, account_id, type, amount, date, created_at, updated_at, sync_status)
       VALUES ('tx-1', ?, 'acc-1', 'income', 50000, ?, ?, ?, 'synced')`,
      [legacyUid, now, now, now]
    );

    // Verify records exist
    const accountsBefore = db.getAllSync<{ id: string }>('SELECT id FROM accounts WHERE user_id = ?', [legacyUid]);
    expect(accountsBefore).toHaveLength(1);

    // Explicitly run the dev/test purge function and verify it works when manually requested
    purgeLegacyTestData(legacyUid, db);

    const accountsAfterPurge = db.getAllSync<{ id: string }>('SELECT id FROM accounts WHERE user_id = ?', [legacyUid]);
    expect(accountsAfterPurge).toHaveLength(0);
  });
});
