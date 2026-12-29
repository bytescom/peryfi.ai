import { sanitizeData } from './sentryRedaction';

/**
 * Local-only logging shim while Sentry is removed for the new app setup.
 * Keeps existing call sites intact without importing `@sentry/react-native`.
 */
export function captureError(
  error: unknown,
  context?: Record<string, unknown>
): string | undefined {
  if (!error) return undefined;

  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    const safeError = sanitizeData(
      error instanceof Error ? { name: error.name, message: error.message } : error
    );
    const safeContext = context ? sanitizeData(context) : undefined;
    console.error('[error]', safeError, safeContext);
  }

  return 'local-logged';
}

/**
 * No-op user context setter kept for compatibility while Sentry is removed.
 */
export function setSentryUser(
  _user: { id: string; email?: string; username?: string } | null
): void {}

/**
 * No-op breadcrumb recorder kept for compatibility while Sentry is removed.
 */
export function addSentryBreadcrumb(_breadcrumb: {
  message: string;
  category?: string;
  level?: 'info' | 'warning' | 'error' | 'debug';
  data?: Record<string, unknown>;
}): void {}
