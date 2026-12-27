import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { AnalyticsScreen } from '@/features/analytics';

export default function BudgetsRoute() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/(tabs)/analytics?tab=budget');
  }, [router]);

  return <AnalyticsScreen initialTab="budget" />;
}
