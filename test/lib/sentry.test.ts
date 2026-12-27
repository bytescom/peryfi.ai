import {
  captureError,
  setSentryUser,
  addSentryBreadcrumb,
  Sentry,
} from '../../src/lib/logging/sentry';

describe('Sentry logging service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('captureError', () => {
    it('captures Error instances via Sentry.captureException', () => {
      const err = new Error('Database transaction failed');
      captureError(err, { table: 'transactions' });

      expect(Sentry.captureException).toHaveBeenCalledWith(err, {
        extra: { table: 'transactions' },
      });
    });

    it('captures string errors via Sentry.captureMessage', () => {
      captureError('Warning: Network degradation', { pingMs: 4500 });

      expect(Sentry.captureMessage).toHaveBeenCalledWith('Warning: Network degradation', {
        extra: { pingMs: 4500 },
      });
    });

    it('returns undefined and ignores falsy errors', () => {
      const result = captureError(null);
      expect(result).toBeUndefined();
      expect(Sentry.captureException).not.toHaveBeenCalled();
      expect(Sentry.captureMessage).not.toHaveBeenCalled();
    });
  });

  describe('setSentryUser', () => {
    it('sets active user context on Sentry', () => {
      setSentryUser({ id: 'user-uuid-456', email: 'user@peryfi.app', username: 'TestUser' });

      expect(Sentry.setUser).toHaveBeenCalledWith({
        id: 'user-uuid-456',
        email: 'user@peryfi.app',
        username: 'TestUser',
      });
    });

    it('clears active user when null is provided', () => {
      setSentryUser(null);

      expect(Sentry.setUser).toHaveBeenCalledWith(null);
    });
  });

  describe('addSentryBreadcrumb', () => {
    it('records breadcrumb with default app category and info level', () => {
      addSentryBreadcrumb({ message: 'User opened settings' });

      expect(Sentry.addBreadcrumb).toHaveBeenCalledWith({
        message: 'User opened settings',
        category: 'app',
        level: 'info',
        data: undefined,
      });
    });

    it('records breadcrumb with custom category and level', () => {
      addSentryBreadcrumb({
        message: 'Sync network retry',
        category: 'sync',
        level: 'warning',
        data: { attempt: 2 },
      });

      expect(Sentry.addBreadcrumb).toHaveBeenCalledWith({
        message: 'Sync network retry',
        category: 'sync',
        level: 'warning',
        data: { attempt: 2 },
      });
    });
  });
});
