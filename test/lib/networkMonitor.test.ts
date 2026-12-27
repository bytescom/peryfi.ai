import {
  isOnlineFromNetInfoState,
  getNetworkStatus,
  checkDeviceOnline,
  subscribeNetworkStatus,
  onNetworkReconnect,
} from '../../src/lib/network/networkMonitor';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

jest.mock('@react-native-community/netinfo', () => {
  return {
    fetch: jest.fn(),
    addEventListener: jest.fn(),
  };
});

describe('networkMonitor', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('isOnlineFromNetInfoState', () => {
    it('returns true when connected and internet is reachable', () => {
      const state = {
        type: 'wifi',
        isConnected: true,
        isInternetReachable: true,
        details: null,
      } as unknown as NetInfoState;
      expect(isOnlineFromNetInfoState(state)).toBe(true);
    });

    it('returns true when connected and isInternetReachable is null (evaluating/platform default)', () => {
      const state = {
        type: 'wifi',
        isConnected: true,
        isInternetReachable: null,
        details: null,
      } as unknown as NetInfoState;
      expect(isOnlineFromNetInfoState(state)).toBe(true);
    });

    it('returns false when disconnected', () => {
      const state = {
        type: 'none',
        isConnected: false,
        isInternetReachable: false,
        details: null,
      } as unknown as NetInfoState;
      expect(isOnlineFromNetInfoState(state)).toBe(false);
    });

    it('returns false when connected to local WiFi but internet is unreachable', () => {
      const state = {
        type: 'wifi',
        isConnected: true,
        isInternetReachable: false,
        details: null,
      } as unknown as NetInfoState;
      expect(isOnlineFromNetInfoState(state)).toBe(false);
    });

    it('returns false for null or undefined state', () => {
      expect(isOnlineFromNetInfoState(null)).toBe(false);
      expect(isOnlineFromNetInfoState(undefined)).toBe(false);
    });
  });

  describe('getNetworkStatus', () => {
    it('resolves mapped status from NetInfo.fetch()', async () => {
      (NetInfo.fetch as jest.Mock).mockResolvedValue({
        type: 'cellular',
        isConnected: true,
        isInternetReachable: true,
      });

      const status = await getNetworkStatus();
      expect(status).toEqual({
        isConnected: true,
        isInternetReachable: true,
        isOnline: true,
        type: 'cellular',
      });
    });

    it('handles unexpected NetInfo fetch errors gracefully', async () => {
      (NetInfo.fetch as jest.Mock).mockRejectedValue(new Error('Native module unavailable'));

      const status = await getNetworkStatus();
      expect(status.type).toBe('unknown');
      expect(typeof status.isOnline).toBe('boolean');
    });
  });

  describe('checkDeviceOnline', () => {
    it('returns false immediately when NetInfo reports isConnected: false without HTTP ping', async () => {
      (NetInfo.fetch as jest.Mock).mockResolvedValue({
        type: 'none',
        isConnected: false,
        isInternetReachable: false,
      });

      const online = await checkDeviceOnline();
      expect(online).toBe(false);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('returns false immediately when NetInfo reports isInternetReachable: false without HTTP ping', async () => {
      (NetInfo.fetch as jest.Mock).mockResolvedValue({
        type: 'wifi',
        isConnected: true,
        isInternetReachable: false,
      });

      const online = await checkDeviceOnline();
      expect(online).toBe(false);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('returns true immediately when NetInfo reports reachable connection without HTTP ping', async () => {
      (NetInfo.fetch as jest.Mock).mockResolvedValue({
        type: 'wifi',
        isConnected: true,
        isInternetReachable: true,
      });

      const online = await checkDeviceOnline();
      expect(online).toBe(true);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('falls back to HTTP ping when isInternetReachable is indeterminate (null)', async () => {
      (NetInfo.fetch as jest.Mock).mockResolvedValue({
        type: 'wifi',
        isConnected: true,
        isInternetReachable: null,
      });

      (global.fetch as jest.Mock).mockResolvedValue({
        status: 204,
        ok: true,
      });

      const online = await checkDeviceOnline();
      expect(online).toBe(true);
      expect(global.fetch).toHaveBeenCalledWith('https://www.google.com/generate_204', expect.any(Object));
    });
  });

  describe('subscribeNetworkStatus', () => {
    it('subscribes to NetInfo.addEventListener and notifies listener', () => {
      let registeredListener: ((state: any) => void) | null = null;
      const unsubscribeMock = jest.fn();

      (NetInfo.addEventListener as jest.Mock).mockImplementation((fn) => {
        registeredListener = fn;
        return unsubscribeMock;
      });

      const mockListener = jest.fn();
      const unsub = subscribeNetworkStatus(mockListener);

      expect(NetInfo.addEventListener).toHaveBeenCalled();
      expect(registeredListener).not.toBeNull();

      registeredListener!({
        type: 'wifi',
        isConnected: true,
        isInternetReachable: true,
      });

      expect(mockListener).toHaveBeenCalledWith({
        isConnected: true,
        isInternetReachable: true,
        isOnline: true,
        type: 'wifi',
      });

      unsub();
      expect(unsubscribeMock).toHaveBeenCalled();
    });
  });

  describe('onNetworkReconnect', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('fires callback when network transitions from offline to online', async () => {
      let registeredListener: ((state: any) => void) | null = null;
      (NetInfo.fetch as jest.Mock).mockResolvedValue({
        type: 'none',
        isConnected: false,
        isInternetReachable: false,
      });
      (NetInfo.addEventListener as jest.Mock).mockImplementation((fn) => {
        registeredListener = fn;
        return jest.fn();
      });

      const onReconnectMock = jest.fn();
      onNetworkReconnect(onReconnectMock, { initialIsOnline: false, debounceMs: 500 });

      // Trigger online transition
      registeredListener!({
        type: 'wifi',
        isConnected: true,
        isInternetReachable: true,
      });

      // Advance debounce timer
      jest.advanceTimersByTime(500);

      expect(onReconnectMock).toHaveBeenCalledTimes(1);
    });

    it('does not fire callback if connection stays online continuously', async () => {
      let registeredListener: ((state: any) => void) | null = null;
      (NetInfo.fetch as jest.Mock).mockResolvedValue({
        type: 'wifi',
        isConnected: true,
        isInternetReachable: true,
      });
      (NetInfo.addEventListener as jest.Mock).mockImplementation((fn) => {
        registeredListener = fn;
        return jest.fn();
      });

      const onReconnectMock = jest.fn();
      onNetworkReconnect(onReconnectMock, { initialIsOnline: true, debounceMs: 500 });

      await Promise.resolve();

      // Emit another online event
      registeredListener!({
        type: 'cellular',
        isConnected: true,
        isInternetReachable: true,
      });

      jest.advanceTimersByTime(1000);

      expect(onReconnectMock).not.toHaveBeenCalled();
    });
  });
});
