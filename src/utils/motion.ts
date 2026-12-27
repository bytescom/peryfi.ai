let animationsEnabled = true;
const listeners = new Set<() => void>();

/** Sets the in-app animations preference and notifies every mounted motion component. */
export function setAnimationsEnabled(enabled: boolean) {
  if (animationsEnabled === enabled) return;
  animationsEnabled = enabled;
  listeners.forEach((listener) => listener());
}

export function animationsOn(): boolean {
  return animationsEnabled;
}

/** Lets React re-render motion components when the preference flips (see `useAnimationsEnabled`). */
export function subscribeAnimations(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
