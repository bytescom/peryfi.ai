import { logAuthEvent } from '../../src/lib/logging/authLog';

describe('logAuthEvent', () => {
  let infoSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    infoSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('emits a namespaced info line for lifecycle events', () => {
    logAuthEvent('login_success', { provider: 'google', claimedGuestData: true });

    expect(infoSpy).toHaveBeenCalledTimes(1);
    const line = infoSpy.mock.calls[0][0] as string;
    expect(line).toContain('[auth] login_success');
    expect(line).toContain('provider=google');
    expect(line).toContain('claimedGuestData=true');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('routes failure events through console.warn with the error message only', () => {
    logAuthEvent('oauth_callback_failed', {
      flow: 'pkce',
      error: new Error('invalid request: code verifier mismatch'),
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const line = warnSpy.mock.calls[0][0] as string;
    expect(line).toContain('[auth] oauth_callback_failed');
    expect(line).toContain('flow=pkce');
    expect(line).toContain('error=invalid request: code verifier mismatch');
    expect(infoSpy).not.toHaveBeenCalled();
  });

  it('caps free-text fields so oversized payloads cannot reach logs', () => {
    logAuthEvent('login_failed', { reason: 'x'.repeat(500) });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const line = warnSpy.mock.calls[0][0] as string;
    expect(line.length).toBeLessThan(300);
  });

  it('never serializes extra properties onto the log line', () => {
    // Simulate a caller trying to sneak a token through an extra field.
    const sneaky = { provider: 'google', token: 'super-secret-token' } as never;
    logAuthEvent('login_success', sneaky);

    const line = infoSpy.mock.calls[0][0] as string;
    expect(line).not.toContain('super-secret-token');
    expect(line).not.toContain('token=');
  });

  it('accepts plain-string errors and ignores empty ones', () => {
    logAuthEvent('login_failed', { error: '   ' });
    expect(warnSpy).not.toHaveBeenCalled();
    expect(infoSpy).toHaveBeenCalledTimes(1);

    logAuthEvent('login_failed', { error: 'Authentication request failed' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('error=Authentication request failed');
  });
});
