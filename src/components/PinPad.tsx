import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Delete } from 'lucide-react-native';
import { Theme } from '../constants/theme';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'] as const;

export function PinPad({
  title,
  subtitle,
  actionLabel,
  error,
  disabled,
  onSubmit,
  onCancel,
}: {
  title: string;
  subtitle: string;
  actionLabel: string;
  error?: string | null;
  disabled?: boolean;
  onSubmit: (pin: string) => void;
  onCancel?: () => void;
}) {
  const [pin, setPin] = useState('');

  const press = (key: (typeof KEYS)[number]) => {
    if (disabled) return;
    if (key === 'del') {
      setPin((current) => current.slice(0, -1));
      return;
    }
    if (key === 'ok') {
      if (pin.length >= 4) onSubmit(pin);
      return;
    }
    setPin((current) => (current.length >= 6 ? current : current + key));
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      <View style={styles.dots} accessibilityLabel={`${pin.length} digits entered`}>
        {Array.from({ length: 6 }, (_, index) => (
          <View key={index} style={[styles.dot, index < pin.length && styles.dotOn]} />
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : <Text style={styles.error}> </Text>}
      {onCancel ? (
        <TouchableOpacity onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel">
          <Text style={styles.cancel}>Cancel</Text>
        </TouchableOpacity>
      ) : null}
      <View style={styles.grid}>
        {KEYS.map((key) => {
          const label = key === 'del' ? 'Delete digit' : key === 'ok' ? actionLabel : key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.key, key === 'ok' && styles.ok]}
              onPress={() => press(key)}
              disabled={disabled || (key === 'ok' && pin.length < 4)}
              accessibilityRole="button"
              accessibilityLabel={label}>
              {key === 'del' ? (
                <Delete size={22} color={Theme.colors.text} />
              ) : (
                <Text style={[styles.keyText, key === 'ok' && styles.okText]}>{key === 'ok' ? actionLabel : key}</Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    paddingHorizontal: 24,
    paddingTop: 36,
  },
  title: {
    fontFamily: Theme.font.bold,
    fontSize: 28,
    color: Theme.colors.text,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: Theme.font.medium,
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: Theme.colors.muted,
  },
  dots: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 28,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Theme.colors.border,
  },
  dotOn: {
    backgroundColor: Theme.colors.primary,
  },
  error: {
    fontFamily: Theme.font.semibold,
    minHeight: 22,
    marginTop: 16,
    color: Theme.colors.danger,
    fontSize: 14,
  },
  cancel: {
    fontFamily: Theme.font.bold,
    marginTop: 8,
    color: Theme.colors.primary,
    fontSize: 15,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 12,
  },
  key: {
    width: '30%',
    flexGrow: 1,
    height: 64,
    borderRadius: 18,
    backgroundColor: Theme.colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ok: {
    backgroundColor: Theme.colors.primary,
  },
  keyText: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
    color: Theme.colors.text,
  },
  okText: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
    fontSize: 16,
  },
});
