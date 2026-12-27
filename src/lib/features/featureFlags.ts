import { getSetting, setSetting } from '@/db/queries/settings';

export type FeatureFlagKey =
  | 'feature_cloud_sync_enabled'
  | 'feature_charts_enabled'
  | 'feature_ai_enabled'
  | 'feature_import_enabled';

const DEFAULT_FLAGS: Record<FeatureFlagKey, boolean> = {
  feature_cloud_sync_enabled: true,
  feature_charts_enabled: true,
  feature_ai_enabled: false, // V2 boundary according to AGENTS.md
  feature_import_enabled: true,
};

/**
 * Emergency remote/local kill-switch.
 * Allows safely turning off a broken or problematic feature in production without redeploying.
 */
export async function isFeatureEnabled(key: FeatureFlagKey): Promise<boolean> {
  try {
    const value = await getSetting(key);
    if (value === '0') return false;
    if (value === '1') return true;
    return DEFAULT_FLAGS[key] ?? true;
  } catch {
    return DEFAULT_FLAGS[key] ?? true;
  }
}

export async function setFeatureFlag(key: FeatureFlagKey, enabled: boolean): Promise<void> {
  try {
    await setSetting(key, enabled ? '1' : '0');
  } catch {
    // Non-critical
  }
}
