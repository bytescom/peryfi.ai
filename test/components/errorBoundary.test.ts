import React from 'react';
import { RouteErrorFallback } from '../../src/components/ErrorBoundary';
import { RetryScreen } from '../../src/components/RetryScreen';

describe('route-level error recovery', () => {
  it('renders the shared retry UI for a failed route', () => {
    const element = RouteErrorFallback({ error: new Error('boom'), retry: () => {} });

    expect(React.isValidElement(element)).toBe(true);
    expect(element.type).toBe(RetryScreen);
    expect(element.props).toMatchObject({ message: 'boom' });
    expect(typeof element.props.onRetry).toBe('function');
  });

  it('falls back to a readable message when the error carries none', () => {
    const element = RouteErrorFallback({ error: {} as Error, retry: () => {} });
    expect(element.props.message).toBe('Something went wrong while drawing this screen.');
  });

  it('invokes the retry callback expo-router hands in', () => {
    const retry = jest.fn();
    RouteErrorFallback({ error: new Error('boom'), retry }).props.onRetry();
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
