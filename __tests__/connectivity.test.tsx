/**
 * No internet: the offline state covers the app while NetInfo reports offline and goes away
 * by itself when the connection returns; calls get a banner instead. Plus the shared Loader.
 */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import NetInfo from '@react-native-community/netinfo';
import { OFFLINE_GRACE_MS, OfflineHost } from '../src/components/ui/Offline';
import { Loader } from '../src/components/ui/Loader';
import { applyNetState, onReconnect, statusOf, useConnectivity, watchConnectivity } from '../src/store/connectivity';
import { useToastStore } from '../src/store/toast';

const ONLINE = { isConnected: true, isInternetReachable: true };
const OFFLINE = { isConnected: false, isInternetReachable: false };

const byTestId = (r: ReactTestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
const text = (r: ReactTestRenderer.ReactTestRenderer) => JSON.stringify(r.toJSON());

beforeEach(() => {
  jest.useFakeTimers();
  useConnectivity.setState({ status: 'unknown', checking: false });
  useToastStore.setState({ current: null });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('connectivity', () => {
  it('reads NetInfo: offline only when known', () => {
    expect(statusOf(OFFLINE)).toBe('offline');
    expect(statusOf({ isConnected: true, isInternetReachable: false })).toBe('offline');
    expect(statusOf({ isConnected: true, isInternetReachable: null })).toBe('online');
    expect(statusOf({ isConnected: null, isInternetReachable: null })).toBe('unknown');
  });

  it('listens to NetInfo', () => {
    const stop = watchConnectivity();
    expect(NetInfo.addEventListener).toHaveBeenCalledWith(applyNetState);
    stop();
  });

  it('shows the offline state when NetInfo reports offline, and hides it back online', async () => {
    const reconnected = jest.fn();
    const off = onReconnect(reconnected);
    let r!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      r = ReactTestRenderer.create(<OfflineHost />);
    });
    // Unknown at launch: nothing flashes.
    expect(byTestId(r, 'offline-overlay')).toHaveLength(0);

    await act(async () => applyNetState(OFFLINE));
    await act(async () => {
      jest.advanceTimersByTime(OFFLINE_GRACE_MS);
    });
    expect(byTestId(r, 'offline-overlay')).toHaveLength(1);
    expect(text(r)).toContain('You’re offline');
    expect(text(r)).toContain('Try again');

    await act(async () => applyNetState(ONLINE));
    expect(byTestId(r, 'offline-overlay')).toHaveLength(0);
    expect(useToastStore.getState().current?.title).toBe('Back online');
    expect(reconnected).toHaveBeenCalledTimes(1);
    off();
    await act(async () => r.unmount());
  });

  it('a moment offline shows nothing', async () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      r = ReactTestRenderer.create(<OfflineHost />);
    });
    await act(async () => applyNetState(OFFLINE));
    await act(async () => {
      jest.advanceTimersByTime(OFFLINE_GRACE_MS / 2);
    });
    await act(async () => applyNetState(ONLINE));
    await act(async () => {
      jest.advanceTimersByTime(OFFLINE_GRACE_MS);
    });
    expect(byTestId(r, 'offline-overlay')).toHaveLength(0);
    await act(async () => r.unmount());
  });

  it('on a call: a banner, never a screen over the call', async () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      r = ReactTestRenderer.create(<OfflineHost onCall />);
    });
    await act(async () => applyNetState(OFFLINE));
    await act(async () => {
      jest.advanceTimersByTime(OFFLINE_GRACE_MS);
    });
    expect(byTestId(r, 'offline-overlay')).toHaveLength(0);
    expect(byTestId(r, 'offline-banner')).toHaveLength(1);
    expect(text(r)).toContain('No internet — trying to reconnect');
    await act(async () => r.unmount());
  });
});

describe('Loader', () => {
  it('renders with the progressbar role', async () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      r = ReactTestRenderer.create(<Loader size="lg" label="Opening the report…" />);
    });
    const bar = r.root.findAll((n) => n.props.accessibilityRole === 'progressbar' && typeof n.type === 'string');
    expect(bar).toHaveLength(1);
    expect(text(r)).toContain('Opening the report…');
    expect(byTestId(r, 'loader-kit')).toHaveLength(1);
  });

  it('is announced as Loading', async () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      r = ReactTestRenderer.create(<Loader size="sm" />);
    });
    expect(r.root.findAll((n) => n.props.accessibilityLabel === 'Loading' && typeof n.type === 'string')).toHaveLength(1);
  });
});
