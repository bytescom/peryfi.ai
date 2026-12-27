import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { AnalyticsScreen } from '@/features/analytics';

export default function TransactionsRoute() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/(tabs)/analytics?tab=transactions');
  }, [router]);

  return <AnalyticsScreen initialTab="transactions" />;
}
