import { runWhenIdle } from '@/utils/idle';

type IdleGlobals = {
  requestIdleCallback?: unknown;
  cancelIdleCallback?: unknown;
};

const g = globalThis as unknown as IdleGlobals;

describe('runWhenIdle', () => {
  const original = { request: g.requestIdleCallback, cancel: g.cancelIdleCallback };

  afterEach(() => {
    g.requestIdleCallback = original.request;
    g.cancelIdleCallback = original.cancel;
    jest.useRealTimers();
  });

  it('uses requestIdleCallback with the given timeout when available', () => {
    const request = jest.fn(() => 42);
    const cancel = jest.fn();
    g.requestIdleCallback = request;
    g.cancelIdleCallback = cancel;

    const task = jest.fn();
    const stop = runWhenIdle(task, 123);

    expect(request).toHaveBeenCalledTimes(1);
    const [callback, options] = request.mock.calls[0] as unknown as [
      () => void,
      { timeout: number },
    ];
    expect(options).toEqual({ timeout: 123 });

    callback();
    expect(task).toHaveBeenCalledTimes(1);

    stop();
    expect(cancel).toHaveBeenCalledWith(42);
  });

  it('falls back to a macrotask when requestIdleCallback is missing', () => {
    jest.useFakeTimers();
    g.requestIdleCallback = undefined;
    g.cancelIdleCallback = undefined;

    const task = jest.fn();
    const stop = runWhenIdle(task);
    expect(task).not.toHaveBeenCalled();

    jest.runAllTimers();
    expect(task).toHaveBeenCalledTimes(1);

    // Cancelling an already-fired task must not throw.
    expect(() => stop()).not.toThrow();
  });

  it('cancels a pending fallback task', () => {
    jest.useFakeTimers();
    g.requestIdleCallback = undefined;
    g.cancelIdleCallback = undefined;

    const task = jest.fn();
    const stop = runWhenIdle(task);
    stop();

    jest.runAllTimers();
    expect(task).not.toHaveBeenCalled();
  });

  it('defaults the timeout to 250ms', () => {
    const request = jest.fn(() => 1);
    g.requestIdleCallback = request;
    g.cancelIdleCallback = jest.fn();

    runWhenIdle(() => {});
    const [, options] = request.mock.calls[0] as unknown as [() => void, { timeout: number }];
    expect(options.timeout).toBe(250);
  });
});
