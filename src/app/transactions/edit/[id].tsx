import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Theme } from '../../../constants/theme';

export default function EditTransactionScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  useEffect(() => {
    if (id) {
      router.replace({
        pathname: '/transactions/new',
        params: { id, mode: 'view' },
      });
    }
  }, [id, router]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: Theme.colors.background,
        justifyContent: 'center',
        alignItems: 'center',
      }}>
      <ActivityIndicator size="small" color={Theme.colors.primary} />
    </View>
  );
}
