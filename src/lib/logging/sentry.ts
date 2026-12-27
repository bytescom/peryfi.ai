import * as Sentry from '@sentry/react-native';

/**
 * Captures an error or exception to Sentry with optional additional context.
 */
export function captureError(
  error: unknown,
  context?: Record<string, unknown>
): string | undefined {
  if (!error) return undefined;

  if (typeof error === 'string') {
    return Sentry.captureMessage(error, { extra: context });
  }

  return Sentry.captureException(error, { extra: context });
}

/**
 * Associates subsequent Sentry error reports and performance traces with the active user.
 */
export function setSentryUser(
  user: { id: string; email?: string; username?: string } | null
): void {
  if (user) {
    Sentry.setUser({
      id: user.id,
      email: user.email,
      username: user.username,
    });
  } else {
    Sentry.setUser(null);
  }
}

/**
 * Records a lightweight breadcrumb to help reconstruct the timeline before an error.
 */
export function addSentryBreadcrumb(breadcrumb: {
  message: string;
  category?: string;
  level?: 'info' | 'warning' | 'error' | 'debug';
  data?: Record<string, unknown>;
}): void {
  Sentry.addBreadcrumb({
    message: breadcrumb.message,
    category: breadcrumb.category || 'app',
    level: breadcrumb.level || 'info',
    data: breadcrumb.data,
  });
}

export { Sentry };
