/* global jest */
// Global Jest setup for React Native & Expo tests

// Reanimated drives its animations from a native UI thread that does not exist under Jest
// (nor does the one the library ships, which needs the same native runtime). This stand-in
// keeps shared values as plain boxes and makes every animation land at once, so a component
// chain that reaches Reanimated can still be imported and rendered.
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View, Text, ScrollView } = require('react-native');

  const makeMutable = (initial) => {
    let current = initial;
    const listeners = new Set();
    const settle = (next) => {
      current = next && typeof next === 'object' ? next.toValue : next;
      listeners.forEach((listener) => listener());
    };
    return {
      get: () => current,
      set: settle,
      modify: (updater) => settle(updater(current)),
      addListener: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      removeListener: (listener) => listeners.delete(listener),
    };
  };

  const ease = () => () => 0;
  const interpolate = (value, input, output) => {
    if (value <= input[0]) return output[0];
    for (let i = 1; i < input.length; i++) {
      if (value <= input[i]) {
        const t = (value - input[i - 1]) / (input[i] - input[i - 1] || 1);
        return output[i - 1] + t * (output[i] - output[i - 1]);
      }
    }
    return output[output.length - 1];
  };

  const animate = (Component) => {
    const AnimatedComponent = React.forwardRef((props, ref) =>
      React.createElement(Component, { ...props, ref })
    );
    AnimatedComponent.displayName = `Animated(${Component?.displayName || Component?.name || 'Component'})`;
    return AnimatedComponent;
  };
  const Animated = Object.assign(animate, {
    View: animate(View),
    Text: animate(Text),
    ScrollView: animate(ScrollView),
    createAnimatedComponent: animate,
  });

  const reanimated = {
    __esModule: true,
    default: Animated,
    Easing: {
      linear: ease(),
      step0: ease(),
      cubic: ease(),
      quad: ease(),
      sin: ease(),
      circle: ease(),
      exp: ease(),
      out: ease,
      in: ease,
      inOut: ease,
      bezier: ease,
      poly: ease,
    },
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    cancelAnimation: jest.fn(),
    useSharedValue: (initial) => React.useMemo(() => makeMutable(initial), []),
    useDerivedValue: (derive) => React.useMemo(() => makeMutable(derive()), []),
    useAnimatedStyle: () => ({}),
    useAnimatedProps: () => ({}),
    useAnimatedScrollHandler: () => () => {},
    useAnimatedReaction: () => {},
    useAnimatedRef: () => React.useRef(null),
    useReducedMotion: () => false,
    runOnJS: (fn) => fn,
    runOnUI: (fn) => fn,
    withTiming: (toValue) => ({ toValue }),
    withSpring: (toValue) => ({ toValue }),
    withDelay: (_delay, next) => next,
    withRepeat: (next) => next,
    withSequence: (first) => first,
    interpolate,
    interpolateColor: (_value, _input, output) => output[output.length - 1],
  };

  // Anything not modelled above is a harmless no-op, so a Reanimated API some component
  // starts using never takes an unrelated test down with it.
  return new Proxy(reanimated, {
    get: (target, prop) => (prop in target ? target[prop] : jest.fn()),
  });
});

jest.mock('expo', () => {
  const actual = jest.requireActual('expo');
  return {
    ...actual,
    isRunningInExpoGo: jest.fn(() => false),
  };
});

jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock')
);

jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  wrap: jest.fn((component) => component),
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  setUser: jest.fn(),
  setTag: jest.fn(),
  setExtra: jest.fn(),
  addBreadcrumb: jest.fn(),
  reactNavigationIntegration: jest.fn(() => ({
    name: 'ReactNavigation',
    registerNavigationContainer: jest.fn(),
  })),
}));

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        const MockIcon = (props) => React.createElement(View, { testID: `lucide-${String(prop)}`, ...props });
        MockIcon.displayName = String(prop);
        return MockIcon;
      },
    }
  );
});

jest.mock('react-native-nitro-google-signin', () => ({
  OneTapResponseTypes: {
    success: 'success',
    noSavedCredentialFound: 'noSavedCredentialFound',
    cancelled: 'cancelled',
  },
  statusCodes: {
    ONE_TAP_START_FAILED: 'ONE_TAP_START_FAILED',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
    IN_PROGRESS: 'IN_PROGRESS',
    SIGN_IN_REQUIRED: 'SIGN_IN_REQUIRED',
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    DEVELOPER_ERROR: 'DEVELOPER_ERROR',
    SIGN_OUT_FAILED: 'SIGN_OUT_FAILED',
    REVOKE_ACCESS_FAILED: 'REVOKE_ACCESS_FAILED',
  },
  isSuccessResponse: (res) => res?.type === 'success' && res?.data != null,
  isCancelledResponse: (res) => res?.type === 'cancelled',
  isNoSavedCredentialFoundResponse: (res) => res?.type === 'noSavedCredentialFound',
  isErrorWithCode: (err) =>
    Boolean(
      err && typeof err === 'object' && typeof err.code === 'string' && typeof err.message === 'string'
    ),
  GoogleOneTapSignIn: {
    configure: jest.fn(),
    checkPlayServices: jest.fn().mockResolvedValue(undefined),
    signIn: jest.fn().mockResolvedValue({ type: 'cancelled', data: null }),
    createAccount: jest.fn().mockResolvedValue({ type: 'cancelled', data: null }),
    presentExplicitSignIn: jest.fn().mockResolvedValue({ type: 'cancelled', data: null }),
    signOut: jest.fn().mockResolvedValue(undefined),
    getCurrentUser: jest.fn().mockReturnValue(null),
    getTokens: jest.fn(),
    clearCachedAccessToken: jest.fn().mockResolvedValue(undefined),
    requestScopes: jest.fn(),
    revokeAccess: jest.fn().mockResolvedValue(undefined),
  },
}));
