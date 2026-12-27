/**
 * Defer non-critical work until the UI thread has spare time.
 *
 * React Native installs `requestIdleCallback` at runtime (`setUpTimers`), but it
 * is not guaranteed on every engine, so fall back to a macrotask. `timeout`
 * guarantees the task still runs when the thread never goes idle, which matters
 * because a busy JS thread is exactly the situation we are trying to avoid.
 */
const IDLE_TIMEOUT_MS = 250;

export function runWhenIdle(task: () => void, timeout = IDLE_TIMEOUT_MS): () => void {
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(() => task(), { timeout });
    return () => cancelIdleCallback(handle);
  }
  const handle = setTimeout(task, 0);
  return () => clearTimeout(handle);
}
