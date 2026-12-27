import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AlertCircle, RefreshCw } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { captureError } from '@/lib/logging/sentry';

interface Props {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  onReset?: () => void;
  style?: any;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Component-level error boundary.
 * Isolates crashes in complex/risky components (charts, stats, imports)
 * so the rest of the screen continues functioning normally.
 */
export class ComponentErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    captureError(error, {
      boundary: 'ComponentErrorBoundary',
      componentStack: errorInfo.componentStack,
    });
  }

  handleRetry = () => {
    this.props.onReset?.();
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      const title = this.props.fallbackTitle || 'Unable to display this section';
      const message =
        this.props.fallbackMessage || 'Your financial data is safe. Please try reloading.';

      return (
        <View style={[styles.container, this.props.style]}>
          <View style={styles.iconWrap}>
            <AlertCircle size={22} color={Theme.colors.primary} strokeWidth={2.2} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={this.handleRetry}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Try again">
            <RefreshCw size={14} color={Theme.colors.white} strokeWidth={2.5} />
            <Text style={styles.retryBtnText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Theme.colors.card,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.border, 0.6),
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: withAlpha(Theme.colors.primary, 0.1),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  title: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.textDark,
    textAlign: 'center',
    marginBottom: 4,
  },
  message: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.muted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 14,
    maxWidth: 280,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  retryBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.white,
  },
});
