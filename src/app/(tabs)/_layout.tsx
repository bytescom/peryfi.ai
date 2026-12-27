import React from 'react';
import { Tabs } from 'expo-router';
import { TabBar, TAB_BAR_SPACE } from '../../components/TabBar';
import { RouteErrorFallback } from '../../components/ErrorBoundary';
import { Theme } from '../../constants/theme';

export { TAB_BAR_SPACE };

/**
 * expo-router renders this instead of the whole screen tree when a tab throws, so a broken
 * screen can be retried on its own instead of blanking the entire app.
 */
export const ErrorBoundary = RouteErrorFallback;

const renderCustomTabBar = (props: any) => <TabBar {...props} />;

/**
 * Tab scene transitions are intentionally disabled.
 *
 * Enabling them flipped react-navigation's `hasTwoStates` to false, which made
 * `ScreenContainer` drive `activityState` from an Animated interpolation and
 * detached screens only after the animation finished. Newly mounted tabs with a
 * lower index than the current one were seeded at progress -1, which the
 * `forShift`/`forFade` interpolators map to opacity 0 — a fully transparent but
 * visible scene. Whenever the JS thread was busy (focus-effect DB reads) the
 * animation stalled on that frame and the tab looked blank.
 *
 * With `animation: 'none'` the inactive screens detach immediately, no scene
 * style interpolation is applied, and every scene renders at opacity 1.
 */
const screenOptions = {
  headerShown: false,
  animation: 'none' as const,
  // Paint the scene ourselves so that no frame can ever show the bare
  // ScreenContainer colour while a tab mounts or unmounts.
  sceneStyle: { backgroundColor: Theme.colors.background },
};

const homeOptions = { title: 'Home' };
const transOptions = { title: 'Trans', href: null as any };
const analyticsOptions = { title: 'Analytics' };
const budgetsOptions = { title: 'Budgets', href: null as any };
const moreOptions = { title: 'More' };

export default function TabLayout() {
  return (
    <Tabs tabBar={renderCustomTabBar} screenOptions={screenOptions}>
      {/* 3 Bottom Slots */}
      <Tabs.Screen name="index" options={homeOptions} />
      <Tabs.Screen name="analytics" options={analyticsOptions} />
      <Tabs.Screen name="more" options={moreOptions} />
      {/* Hidden fallbacks for legacy routes */}
      <Tabs.Screen name="transactions" options={transOptions} />
      <Tabs.Screen name="budgets" options={budgetsOptions} />
    </Tabs>
  );
}