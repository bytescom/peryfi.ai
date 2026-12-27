import React from 'react';
import { RetryScreen } from './RetryScreen';
import { captureError } from '../lib/logging/sentry';

interface State {
  error: Error | null;
}

interface FallbackProps {
  error: Error;
  retry: () => void | Promise<void>;
}

/**
 * Route-level fallback for expo-router.
 *
 * A route or layout that exports `ErrorBoundary` gets wrapped in expo-router's `Try` boundary,
 * which renders this component with `{ error, retry }` and keeps every sibling route mounted.
 * That is the difference between losing one screen and losing the whole app: `AppErrorBoundary`
 * below is a full-screen net used only around the root stack.
 */
export function RouteErrorFallback({ error, retry }: FallbackProps) {
  return (
    <RetryScreen
      title="This screen stopped working"
      message={error?.message || 'Something went wrong while drawing this screen.'}
      onRetry={() => {
        void retry();
      }}
    />
  );
}

export class AppErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    captureError(error, {
      componentStack: errorInfo.componentStack,
    });
  }

  retry = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <RetryScreen
          title="Something went wrong"
          message={this.state.error.message || 'peryfi.ai hit a problem and stopped.'}
          onRetry={this.retry}
        />
      );
    }
    return this.props.children;
  }
}
