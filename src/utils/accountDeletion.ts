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
  if (!supabase) return { success: false, error: 'Cloud deletion is unavailable.' };
  try {
    const session = await getAuthSession();
    if (!session?.user?.id || session.user.id !== useAuthStore.getState().user?.id) {
      return { success: false, error: 'Sign in again to delete this account.' };
    }
    // A partial table purge cannot substitute for deleting the auth identity.
    const { error, data } = await supabase.rpc('delete_user_account');
    if (error || data === false || data?.success === false) {
      return { success: false, error: 'Cloud deletion was not confirmed. Please retry.' };
    }
  } catch {
    return { success: false, error: 'Could not confirm cloud deletion. Please reconnect and retry.' };
  }

  await signOut({ scope: 'global' }).catch(() => undefined);
  await resetAppToFreshState();
  await useAuthStore.getState().signOut();
  useFinanceStore.getState().resetStore();
  return { success: true };
}
