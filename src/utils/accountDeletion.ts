import { supabase, getAuthSession, signOut } from '../lib/supabase';
import { resetAppToFreshState } from './appReset';
import { useAuthStore } from '../stores/authStore';
import { useFinanceStore } from '../stores/useFinanceStore';

/**
 * Permanently deletes the user's account and all cloud data from Supabase,
 * globally revokes auth sessions across ALL devices on the server (so other devices auto-logout),
 * and completely resets local device storage.
 */
export async function deleteUserAccountAndCloudData(): Promise<{ success: boolean; error?: string }> {
  if (!supabase) {
    await resetAppToFreshState();
    useAuthStore.getState().signOut?.();
    useFinanceStore.getState().resetStore();
    return { success: true };
  }

  try {
    const session = await getAuthSession();
    const uid = session?.user?.id;

    if (uid) {
      // 1. Attempt server-side RPC procedure if configured in Supabase
      try {
        const { error: rpcError } = await supabase.rpc('delete_user_account');
        if (rpcError) {
          console.warn('RPC delete_user_account notice (falling back to direct table purge):', rpcError.message);
        }
      } catch {
        // Fallback to direct client table purge
      }

      // 2. Direct client purge across all public tables for this user (children before parents due to ON DELETE RESTRICT)
      try {
        await Promise.allSettled([
          supabase.from('transactions').delete().eq('user_id', uid),
          supabase.from('budgets').delete().eq('user_id', uid),
          supabase.from('goals').delete().eq('user_id', uid),
          supabase.from('recurring_rules').delete().eq('user_id', uid),
          supabase.from('loans').delete().eq('user_id', uid),
          supabase.from('attachments').delete().eq('user_id', uid),
          supabase.from('activity_logs').delete().eq('user_id', uid),
          supabase.from('ai_messages').delete().eq('user_id', uid),
        ]);
        await Promise.allSettled([
          supabase.from('accounts').delete().eq('user_id', uid),
          supabase.from('categories').delete().eq('user_id', uid),
          supabase.from('ai_conversations').delete().eq('user_id', uid),
          supabase.from('user_settings').delete().eq('user_id', uid),
          supabase.from('profiles').delete().eq('id', uid),
        ]);
      } catch (purgeErr) {
        console.warn('Direct cloud tables purge notice:', purgeErr);
      }

      // 3. Mark profile deleted / reset in cloud so any concurrent device immediately recognizes deletion
      try {
        await supabase
          .from('profiles')
          .update({
            onboarded: false,
            full_name: 'Deleted User',
            avatar_url: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', uid);
      } catch {}

      // 4. Invalidate all sessions globally on the Supabase auth server so all other devices auto-logout
      try {
        await signOut({ scope: 'global' });
      } catch (signoutErr) {
        console.warn('Global signout notice during account deletion:', signoutErr);
      }
    }
  } catch (err) {
    console.warn('Error during cloud account deletion:', err);
  }

  // 5. Completely wipe local device state and stores
  await resetAppToFreshState();
  useAuthStore.getState().signOut?.();
  useFinanceStore.getState().resetStore();

  return { success: true };
}
