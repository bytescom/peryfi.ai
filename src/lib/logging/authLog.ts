import { Platform } from 'react-native';
import { addSentryBreadcrumb } from './sentry';

/**
 * Structured authentication event logging.
 *
 * Security contract (do not weaken):
 * - Only the allowlisted, non-sensitive fields below can ever be logged. The detail
 *   type has no way to carry raw URLs, access tokens, refresh tokens, authorization
 *   codes, or PKCE verifiers — extra properties are not read, and free-text fields
 *   are length-capped.
 * - Errors are reduced to `error.message` before logging.
 * Events go to the dev console (grep "[auth]") and to Sentry breadcrumbs, so
 * production crash reports carry the auth timeline that led up to them.
 */

export type AuthEvent =
  | 'login_started'
  | 'login_success'
  | 'login_cancelled'
  | 'login_failed'
  | 'session_restored'
  | 'session_lost'
  | 'signout_started'
  | 'signout_completed'
  | 'oauth_callback_received'
  | 'oauth_callback_failed'
  | 'oauth_redirect_rejected'
  | 'profile_sync_failed';

export interface AuthEventDetail {
  /** Auth provider identifier, e.g. 'google'. */
  provider?: string;
  /** Which OAuth sub-flow ran, e.g. 'pkce' | 'implicit'. */
  flow?: string;
  /** Short human-readable reason (never raw URLs or payloads). */
  reason?: string;
  /** Error whose `.message` is extracted and capped; objects are never serialized. */
  error?: unknown;
  anonymous?: boolean;
  claimedGuestData?: boolean;
}

const MAX_FIELD_LENGTH = 160;

function safeField(value: unknown): string | undefined {
  if (value == null) return undefined;
  const text = String(value).trim();
  return text ? text.slice(0, MAX_FIELD_LENGTH) : undefined;
}

export function logAuthEvent(event: AuthEvent, detail: AuthEventDetail = {}): void {
  const data: Record<string, string | boolean> = { platform: Platform.OS };

  const provider = safeField(detail.provider);
  const flow = safeField(detail.flow);
  const reason = safeField(detail.reason);
  const errorText =
    detail.error instanceof Error ? safeField(detail.error.message) : safeField(detail.error);

  if (provider) data.provider = provider;
  if (flow) data.flow = flow;
  if (reason) data.reason = reason;
  if (errorText) data.error = errorText;
  if (detail.anonymous !== undefined) data.anonymous = detail.anonymous;
  if (detail.claimedGuestData !== undefined) data.claimedGuestData = detail.claimedGuestData;

  const meta = Object.entries(data)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ');
  const line = `[auth] ${event}${meta ? ` (${meta})` : ''}`;

  if (errorText || reason) console.warn(line);
  else console.info(line);

  addSentryBreadcrumb({
    message: line,
    category: 'auth',
    level: errorText ? 'warning' : 'info',
    data,
  });
}
