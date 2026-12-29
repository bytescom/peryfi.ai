import {
  captureError,
  setSentryUser,
  addSentryBreadcrumb,
} from '../../src/lib/logging/sentry';

describe('Local logging shim (Sentry removed)', () => {
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  describe('captureError', () => {
    it('handles Error instances without throwing', () => {
      const err = new Error('Database transaction failed');
      expect(captureError(err, { table: 'transactions' })).toBe('local-logged');
    });

    it('handles string errors without throwing', () => {
      expect(captureError('Warning: Network degradation', { pingMs: 4500 })).toBe('local-logged');
    });

    it('returns undefined and ignores falsy errors', () => {
      expect(captureError(null)).toBeUndefined();
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  describe('setSentryUser', () => {
    it('accepts user context and null without throwing', () => {
      expect(() =>
        setSentryUser({ id: 'user-uuid-456', email: 'user@peryfi.app', username: 'TestUser' })
      ).not.toThrow();
      expect(() => setSentryUser(null)).not.toThrow();
    });
  });

  describe('addSentryBreadcrumb', () => {
    it('accepts breadcrumbs with minimal or full metadata without throwing', () => {
      expect(() => addSentryBreadcrumb({ message: 'User opened settings' })).not.toThrow();
      expect(() =>
        addSentryBreadcrumb({
          message: 'Sync network retry',
          category: 'sync',
          level: 'warning',
          data: { attempt: 2 },
        })
      ).not.toThrow();
    });
  });
});
