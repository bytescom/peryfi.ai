/**
 * Lightweight debounced sync scheduler shared across DB mutation queries and
 * Zustand slices without introducing circular imports into `syncManager.ts`.
 */
let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleBackgroundSync(delayMs = 2000): void {
  if (process.env.NODE_ENV === 'test') return;

  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
  }

  syncDebounceTimer = setTimeout(() => {
    syncDebounceTimer = null;
    void import('./syncManager')
      .then(({ performSync }) => performSync())
      .then((res) => {
        if (res && !res.isOffline) {
          return import('../stores/useFinanceStore')
            .then(({ useFinanceStore }) => useFinanceStore.getState().loadData());
        }
      })
      .catch(() => {});
  }, delayMs);
}
