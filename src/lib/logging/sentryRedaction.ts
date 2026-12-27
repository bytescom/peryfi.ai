const SENSITIVE_KEYS = new Set([
  'balance',
  'amount',
  'totalbalance',
  'amountcents',
  'amountpaise',
  'note',
  'notes',
  'memo',
  'merchant',
  'payee',
  'passphrase',
  'pin',
  'password',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'email',
  'phonenumber',
  'phone',
  'account_number',
  'accountnumber',
  'user_name',
  'username',
]);

/**
 * Recursively redacts sensitive financial and personal values from objects before transmission to Sentry.
 */
export function sanitizeData(data: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (depth > 6 || data == null) return data;

  if (typeof data === 'string') {
    return data
      .replace(/[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+/g, '[REDACTED_EMAIL]')
      .replace(/(?:₹|\$|€|£)\s*[0-9,]+(?:\.[0-9]{2})?/g, '[REDACTED_AMOUNT]');
  }

  if (typeof data !== 'object') {
    return data;
  }

  if (seen.has(data as object)) {
    return '[CIRCULAR]';
  }
  seen.add(data as object);

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeData(item, depth + 1, seen));
  }

  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    const lowerKey = key.toLowerCase().replace(/[-_]/g, '');
    if (SENSITIVE_KEYS.has(lowerKey)) {
      clean[key] = '[REDACTED_FINANCIAL_DATA]';
    } else {
      clean[key] = sanitizeData(value, depth + 1, seen);
    }
  }
  return clean;
}

/**
 * Sentry beforeSend hook: ensures NO financial balances, notes, or PII ever leave the device.
 */
export function sentryBeforeSend(event: any, _hint?: any): any {
  if (!event) return event;
  if (event.extra) {
    event.extra = sanitizeData(event.extra) as Record<string, unknown>;
  }

  // Exception strings and message text can embed emails or amounts
  // (e.g. `throw new Error("Failed to save ₹500 for a@b.com")`) — scrub them too.
  if (typeof event.message === 'string') {
    event.message = sanitizeData(event.message) as string;
  }
  if (event.exception?.values && Array.isArray(event.exception.values)) {
    event.exception.values = event.exception.values.map((entry: any) =>
      entry && typeof entry.value === 'string'
        ? { ...entry, value: sanitizeData(entry.value) }
        : entry
    );
  }
  if (event.tags && typeof event.tags === 'object') {
    event.tags = sanitizeData(event.tags) as Record<string, unknown>;
  }
  if (event.contexts && typeof event.contexts === 'object') {
    event.contexts = sanitizeData(event.contexts) as Record<string, unknown>;
  }

  if (event.breadcrumbs && Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs.map((crumb: any) => sentryBeforeBreadcrumb(crumb));
  }

  if (event.user) {
    // Only keep pseudonymized user id; never send email or username in reports
    event.user = {
      id: event.user.id ? String(event.user.id).slice(0, 16) : undefined,
    };
  }

  return event;
}

/**
 * Sentry beforeBreadcrumb hook: scrubs UI interaction logs of transaction amounts and notes.
 */
export function sentryBeforeBreadcrumb(breadcrumb: any, _hint?: any): any {
  if (!breadcrumb) return breadcrumb;
  if (breadcrumb.data) {
    breadcrumb.data = sanitizeData(breadcrumb.data) as Record<string, unknown>;
  }
  if (breadcrumb.message) {
    breadcrumb.message = sanitizeData(breadcrumb.message) as string;
  }
  return breadcrumb;
}
