import { GoogleOneTapSignIn } from 'react-native-nitro-google-signin';
import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { createAccount, getAccounts, getAccountBalances } from '../../src/db/queries/accounts';
import { createTransaction, getTransactions } from '../../src/db/queries/transactions';
import { createCategory } from '../../src/db/queries/categories';
import { setBudgetLimit, getBudgetRows } from '../../src/db/queries/budgets';
import { createGoal, getGoals } from '../../src/db/queries/goals';
import { createLoan, getLoans } from '../../src/db/queries/loans';
import { createRecurringRule, listRecurringRules } from '../../src/db/queries/recurringRules';
import { saveAttachment } from '../../src/db/queries/attachments';
import { getActiveUserId, setActiveUserId, claimGuestDataForUser } from '../../src/db/queries/activeUser';
import { signInWithGoogle, setSupabaseClient } from '../../src/lib/supabase';

describe('Bug 4: Profile Page Redirection, Sync Screen, and Google Account Linking', () => {
  let db: ReturnType<typeof createMemoryDb>;

  beforeEach(() => {
    db = createMemoryDb();
    runMigrations(db);
  });

  describe('1. Navigation & Route Disambiguation', () => {
    it('Settings screen routes Cloud Sync to /settings/sync, NOT /profile', () => {
      // Load SettingsScreen module to verify menu route configuration
      const { SettingsScreen } = require('../../src/features/settings/screens/SettingsScreen');
      expect(SettingsScreen).toBeDefined();

      // Read SettingsScreen source code to assert exact route definition
      const fs = require('fs');
      const settingsCode = fs.readFileSync('src/features/settings/screens/SettingsScreen.tsx', 'utf8');

      // Cloud Sync & Offline Mode must point to /settings/sync
      expect(settingsCode).toContain("id: 'sync'");
      expect(settingsCode).toContain("href: '/settings/sync'");
      expect(settingsCode).not.toMatch(/id:\s*'sync'[\s\S]*?href:\s*'\/profile'/);

      // Account card in Settings must continue pointing to /profile
      expect(settingsCode).toContain("router.push('/profile')");
    });

    it('Sync screen route files exist and export SyncScreen', () => {
      const syncRoute = require('../../src/app/settings/sync');
      expect(syncRoute.default).toBeDefined();

      const syncAlias = require('../../src/app/sync');
      expect(syncAlias.default).toBeDefined();

      const { SyncScreen } = require('../../src/features/settings/screens/SyncScreen');
      expect(SyncScreen).toBeDefined();
    });
  });

  describe('2. Google Authentication', () => {
    const originalWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

    beforeEach(() => {
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID =
        'test-web-client-id.apps.googleusercontent.com';
    });

    afterEach(() => {
      setSupabaseClient(null);
      if (originalWebClientId === undefined) {
        delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
      } else {
        process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = originalWebClientId;
      }
      jest.clearAllMocks();
    });

    it('exchanges native Google ID token and nonce via Supabase signInWithIdToken', async () => {
      (GoogleOneTapSignIn.signIn as jest.Mock).mockResolvedValueOnce({
        type: 'success',
        data: {
          user: {
            id: 'google-sub-123',
            email: 'user@example.com',
            name: 'Test User',
            givenName: 'Test',
            familyName: 'User',
            photo: null,
          },
          scopes: ['openid', 'email', 'profile'],
          idToken: 'mock-google-id-token',
          serverAuthCode: null,
        },
      });

      const mockSignInWithIdToken = jest.fn().mockResolvedValue({
        data: {
          user: { id: 'usr-google-123', email: 'user@example.com' },
          session: { access_token: 'supabase-jwt', user: { id: 'usr-google-123' } },
        },
        error: null,
      });

      setSupabaseClient({
        auth: {
          signInWithIdToken: mockSignInWithIdToken,
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
      });

      const result = await signInWithGoogle();

      expect(GoogleOneTapSignIn.configure).toHaveBeenCalledWith(
        expect.objectContaining({
          webClientId: 'test-web-client-id.apps.googleusercontent.com',
          nonce: expect.stringMatching(/^[a-f0-9]{64}$/),
        })
      );
      expect(mockSignInWithIdToken).toHaveBeenCalledWith({
        provider: 'google',
        token: 'mock-google-id-token',
        nonce: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
      expect(result.success).toBe(true);
      expect(result.error).toBeUndefined();
    });
  });

  describe('3. Claiming Guest and Anonymous Data for Permanent Google User', () => {
    it('claims all records from guest and previous anonymous session for newly linked Google user', async () => {
      const anonUserId = 'anon-guest-uuid-123';
      const googleUserId = 'google-permanent-uuid-999';

      // 1. User starts as an anonymous guest
      setActiveUserId(anonUserId, db);
      expect(getActiveUserId(db)).toBe(anonUserId);

      // Create an account and transaction under anonymous guest
      const accId = await createAccount(
        { name: 'My Cash', type: 'cash', initialBalance: 1500 },
        db
      );
      const catId = await createCategory(
        { name: 'Groceries', type: 'expense', icon: 'groceries', color: '#10B981' },
        db
      );
      const txId = await createTransaction(
        {
          accountId: accId,
          categoryId: catId,
          type: 'expense',
          amount: 250,
          date: '2026-10-28',
          note: 'Market purchase',
        },
        db
      );
      await setBudgetLimit(catId, '2026-10', 1000, db);
      await createGoal({ name: 'Emergency Fund', target: 5000, targetDate: '2027-01-01' }, db);
      await createLoan({ direction: 'owed', name: 'Bob', amount: 500 }, db);
      await createRecurringRule(
        {
          name: 'Internet',
          amount: 800,
          interval: 'monthly',
          nextDue: '2026-11-01',
          kind: 'subscription',
          accountId: accId,
        },
        db
      );
      await saveAttachment(
        {
          transactionId: txId,
          fileName: 'receipt.jpg',
          fileSize: 1024,
          contentType: 'image/jpeg',
          storagePath: 'receipts/receipt.jpg',
        },
        db
      );

      // Verify anonymous user sees their data
      const anonAccounts = await getAccounts({ includeArchived: true }, db);
      expect(anonAccounts.some((a) => a.id === accId)).toBe(true);
      const anonTxs = await getTransactions(undefined, db);
      expect(anonTxs).toHaveLength(1);

      // 2. User links Google account: claimGuestDataForUser transfers all records
      claimGuestDataForUser(googleUserId, db, anonUserId);
      setActiveUserId(googleUserId, db);

      // 3. Verify the new Google user inherits ALL records
      expect(getActiveUserId(db)).toBe(googleUserId);

      const googleAccounts = await getAccounts({ includeArchived: true }, db);
      expect(googleAccounts.some((a) => a.id === accId)).toBe(true);

      const googleTxs = await getTransactions(undefined, db);
      expect(googleTxs).toHaveLength(1);
      expect(googleTxs[0].id).toBe(txId);
      expect(googleTxs[0].note).toBe('Market purchase');

      // Verify records are queued for immediate cloud sync upload (pending_insert)
      const rawAccounts = db.getAllSync<{ user_id: string; sync_status: string }>(
        'SELECT user_id, sync_status FROM accounts WHERE id = ?',
        [accId]
      );
      expect(rawAccounts[0].user_id).toBe(googleUserId);
      expect(rawAccounts[0].sync_status).toBe('pending_insert');

      const rawTxs = db.getAllSync<{ user_id: string; sync_status: string }>(
        'SELECT user_id, sync_status FROM transactions WHERE id = ?',
        [txId]
      );
      expect(rawTxs[0].user_id).toBe(googleUserId);
      expect(rawTxs[0].sync_status).toBe('pending_insert');

      const rawAttachments = db.getAllSync<{ user_id: string; sync_status: string }>(
        'SELECT user_id, sync_status FROM attachments WHERE transaction_id = ?',
        [txId]
      );
      expect(rawAttachments[0].user_id).toBe(googleUserId);
      expect(rawAttachments[0].sync_status).toBe('pending_insert');
    });

    it('does not clobber records belonging to a different permanent user', async () => {
      const userA = 'permanent-user-aaa';
      const anonUser = 'anon-session-bbb';
      const userC = 'google-user-ccc';

      // User A creates an account
      setActiveUserId(userA, db);
      const accAId = await createAccount(
        { name: "User A's Vault", type: 'bank', initialBalance: 9999 },
        db
      );

      // Anon creates an account
      setActiveUserId(anonUser, db);
      const anonAccId = await createAccount(
        { name: 'Guest Wallet', type: 'cash', initialBalance: 100 },
        db
      );

      // User C signs in and claims from anonUser
      claimGuestDataForUser(userC, db, anonUser);
      setActiveUserId(userC, db);

      // User C sees only their claimed account
      const userCAccounts = await getAccounts({ includeArchived: true }, db);
      expect(userCAccounts).toHaveLength(1);
      expect(userCAccounts[0].id).toBe(anonAccId);

      // User A's account remains completely untouched and isolated!
      setActiveUserId(userA, db);
      const userAAccounts = await getAccounts({ includeArchived: true }, db);
      expect(userAAccounts).toHaveLength(1);
      expect(userAAccounts[0].id).toBe(accAId);
    });
  });

  describe('4. Zero Mock Data & Accurate Zero Balance', () => {
    it('initializes pristine database with zero mock budgets and accurate zero balance', async () => {
      // 1. Fresh database has zero budgets
      const budgetRows = await getBudgetRows('2026-10', db);
      const activeBudgets = budgetRows.filter((r) => r.limit > 0 || r.spent > 0);
      expect(activeBudgets).toHaveLength(0);

      // 2. Fresh database has zero transactions
      const txs = await getTransactions(undefined, db);
      expect(txs).toHaveLength(0);

      // 3. Cash account created with 0 initial balance displays exactly 0.00 (no 12,040 mock amount)
      const cashAccId = await createAccount(
        { name: 'Cash', type: 'cash', initialBalance: 0 },
        db
      );
      const balances = await getAccountBalances(db);
      const cashAcc = balances.find((a) => a.id === cashAccId);
      expect(cashAcc).toBeDefined();
      expect(cashAcc?.balance).toBe(0);
    });
  });
});
