import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, RefreshCw, ShieldCheck } from 'lucide-react-native';
import { Theme, withAlpha } from '../constants/theme';

export interface RetryScreenProps {
  title?: string;
  message?: string;
  onRetry: () => void | Promise<void>;
  onGoBack?: () => void;
}

export function RetryScreen({
  title = 'Something went wrong',
  message,
  onRetry,
  onGoBack,
}: RetryScreenProps) {
  const router = useRouter();
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const handleGoBack = () => {
    if (onGoBack) {
      onGoBack();
    } else {
      try {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/');
        }
      } catch {
        // Safe fallback
      }
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <View style={styles.iconBadge}>
          <ShieldCheck size={28} color={Theme.colors.primary} strokeWidth={2.2} />
        </View>

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.reassuranceMessage}>
          Your data is safe on this device. Please try again or return to the previous screen.
        </Text>

        <View style={styles.buttonGroup}>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={onRetry}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Try again">
            <RefreshCw size={15} color={Theme.colors.white} strokeWidth={2.5} />
            <Text style={styles.primaryButtonText}>Try again</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={handleGoBack}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <ArrowLeft size={15} color={Theme.colors.textDark} strokeWidth={2.2} />
            <Text style={styles.secondaryButtonText}>Go back</Text>
          </TouchableOpacity>
        </View>

        {__DEV__ && message ? (
          <View style={styles.devSection}>
            <TouchableOpacity
              onPress={() => setShowTechnicalDetails(!showTechnicalDetails)}
              accessibilityRole="button"
              accessibilityLabel="Toggle error details">
              <Text style={styles.devToggleText}>
                {showTechnicalDetails ? 'Hide technical error' : 'Show technical error (Developer Mode)'}
              </Text>
            </TouchableOpacity>
            {showTechnicalDetails ? (
              <View style={styles.devErrorBox}>
                <Text style={styles.devErrorText}>{message}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Theme.colors.card,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.border, 0.7),
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: withAlpha(Theme.colors.primary, 0.1),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontFamily: Theme.font.bold,
    fontSize: 20,
    color: Theme.colors.textDark,
    marginBottom: 8,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  reassuranceMessage: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    lineHeight: 21,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginBottom: 24,
  },
  buttonGroup: {
    width: '100%',
    gap: 10,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.primary,
    borderRadius: 14,
    paddingVertical: 13,
  },
  primaryButtonText: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
    fontSize: 15,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
    borderRadius: 14,
    paddingVertical: 13,
  },
  secondaryButtonText: {
    fontFamily: Theme.font.semibold,
    color: Theme.colors.textDark,
    fontSize: 14,
  },
  devSection: {
    marginTop: 16,
    width: '100%',
    alignItems: 'center',
  },
  devToggleText: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: Theme.colors.muted,
    textDecorationLine: 'underline',
  },
  devErrorBox: {
    marginTop: 8,
    padding: 10,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    width: '100%',
  },
  devErrorText: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: '#334155',
  },
});
