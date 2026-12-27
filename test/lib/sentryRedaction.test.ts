import {
  sanitizeData,
  sentryBeforeSend,
  sentryBeforeBreadcrumb,
} from '../../src/lib/logging/sentryRedaction';

describe('sentryRedaction financial data scrubber', () => {
  it('redacts financial keys such as balance, amount, notes, merchant, and passphrase', () => {
    const rawContext = {
      user_id: 'usr-123',
      balance: 500000,
      amount: 25000,
      notes: 'Secret purchase at Grocery Store',
      merchant: 'Fresh Mart',
      passphrase: 'super-secret-backup-pass',
      safeMetric: 'render_duration_ms',
    };

    const sanitized = sanitizeData(rawContext) as Record<string, unknown>;

    expect(sanitized.user_id).toBe('usr-123');
    expect(sanitized.safeMetric).toBe('render_duration_ms');
    expect(sanitized.balance).toBe('[REDACTED_FINANCIAL_DATA]');
    expect(sanitized.amount).toBe('[REDACTED_FINANCIAL_DATA]');
    expect(sanitized.notes).toBe('[REDACTED_FINANCIAL_DATA]');
    expect(sanitized.merchant).toBe('[REDACTED_FINANCIAL_DATA]');
    expect(sanitized.passphrase).toBe('[REDACTED_FINANCIAL_DATA]');
  });

  it('scrubs email addresses and currency strings from free-form text', () => {
    const message = 'Failed to sync with user test.account@example.com for ₹1,250.00';
    const clean = sanitizeData(message);

    expect(clean).toContain('[REDACTED_EMAIL]');
    expect(clean).toContain('[REDACTED_AMOUNT]');
    expect(clean).not.toContain('test.account@example.com');
    expect(clean).not.toContain('₹1,250.00');
  });

  it('strips PII from Sentry event user before sending', () => {
    const event = {
      user: {
        id: 'usr-1234567890abcdef',
        email: 'private@domain.com',
        username: 'Pankaj',
      },
      extra: {
        balance: 99999,
        action: 'button_press',
      },
    };

    const scrubbed = sentryBeforeSend(event as any);

    expect(scrubbed?.user?.id).toBe('usr-1234567890ab');
    expect((scrubbed?.user as any)?.email).toBeUndefined();
    expect((scrubbed?.user as any)?.username).toBeUndefined();
    expect(scrubbed?.extra?.balance).toBe('[REDACTED_FINANCIAL_DATA]');
    expect(scrubbed?.extra?.action).toBe('button_press');
  });

  it('sanitizes breadcrumbs before recording', () => {
    const breadcrumb = {
      message: 'User entered amount for note: Dinner with client at ₹450',
      category: 'ui.click',
      data: {
        amount: 45000,
      },
    };

    const clean = sentryBeforeBreadcrumb(breadcrumb as any);

    expect(clean.message).toContain('[REDACTED_AMOUNT]');
    expect(clean.data?.amount).toBe('[REDACTED_FINANCIAL_DATA]');
  });

  it('safely handles circular references without infinite loops', () => {
    const circularObj: any = { tag: 'diagnostics' };
    circularObj.self = circularObj;

    const result = sanitizeData(circularObj) as any;
    expect(result.tag).toBe('diagnostics');
    expect(result.self).toBe('[CIRCULAR]');
  });

  it('scrubs exception values, message, tags, and contexts before sending', () => {
    const event = {
      message: 'Checkout failed for user buyer@example.com',
      exception: {
        values: [
          { type: 'Error', value: 'Could not save ₹1,499.00 for payer@shop.io' },
          { type: 'TypeError', value: null },
        ],
      },
      tags: { vendorEmail: 'vendor@corp.com', screen: 'checkout' },
      contexts: { device: { deviceName: 'owed ₹250.00' } },
    };

    const scrubbed = sentryBeforeSend(event as any);

    expect(scrubbed.message).toContain('[REDACTED_EMAIL]');
    expect(scrubbed.message).not.toContain('buyer@example.com');
    expect(scrubbed.exception.values[0].value).toContain('[REDACTED_AMOUNT]');
    expect(scrubbed.exception.values[0].value).not.toContain('payer@shop.io');
    expect(scrubbed.exception.values[1].value).toBeNull();
    expect(scrubbed.tags.vendorEmail).toBe('[REDACTED_EMAIL]');
    expect(scrubbed.tags.screen).toBe('checkout');
    expect(scrubbed.contexts.device.deviceName).toContain('[REDACTED_AMOUNT]');
  });
});
