/**
 * Whether the phone has internet, from NetInfo, for the whole app.
 *
 * - `unknown` until NetInfo first answers, so nothing flashes on launch.
 * - `offline` when there's no connection, or the connection is known not to reach the internet
 *   (`isInternetReachable === false`; null means "not checked yet" and doesn't count).
 * - Back online after being offline: a "Back online" toast, then whatever registered with
 *   `onReconnect` runs (the app shell's catch-up sync).
 */
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { create } from 'zustand';
import { showToast } from './toast';

export type Connectivity = 'unknown' | 'online' | 'offline';

interface State {
  status: Connectivity;
  /** "Try again" is checking the connection. */
  checking: boolean;
}

export const useConnectivity = create<State>(() => ({ status: 'unknown', checking: false }));

export function statusOf(net: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>): Connectivity {
  if (net.isConnected === false || net.isInternetReachable === false) return 'offline';
  if (net.isConnected == null) return 'unknown';
  return 'online';
}

const reconnectListeners = new Set<() => void>();

/** Runs `fn` each time the app comes back online after being offline. Returns the unsubscribe. */
export function onReconnect(fn: () => void): () => void {
  reconnectListeners.add(fn);
  return () => {
    reconnectListeners.delete(fn);
  };
}

/** Applies a NetInfo reading. */
export function applyNetState(net: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>) {
  const next = statusOf(net);
  const prev = useConnectivity.getState().status;
  if (next === prev || next === 'unknown') return;
  useConnectivity.setState({ status: next });
  if (prev === 'offline' && next === 'online') {
    showToast('Back online', 'success');
    reconnectListeners.forEach((fn) => fn());
  }
}

/** Starts listening to NetInfo (once, from the app shell). Returns the unsubscribe. */
export function watchConnectivity(): () => void {
  const unsubscribe = NetInfo.addEventListener(applyNetState);
  NetInfo.fetch().then(applyNetState, () => undefined);
  return () => unsubscribe?.();
}

/** Shown at least this long, so "Try again" visibly checks instead of flickering. */
const MIN_CHECK_MS = 700;

/** "Try again": asks NetInfo to check the connection now. */
export async function recheckConnectivity(): Promise<void> {
  if (useConnectivity.getState().checking) return;
  useConnectivity.setState({ checking: true });
  const started = Date.now();
  try {
    const net = await NetInfo.refresh();
    const wait = MIN_CHECK_MS - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    applyNetState(net);
  } catch {
    // Still offline as far as we know; the listener reports any change.
  } finally {
    useConnectivity.setState({ checking: false });
  }
}

/** False only when the phone is known to be offline. */
export function useOnline(): boolean {
  return useConnectivity((s) => s.status !== 'offline');
}

/** For non-React code (the API client). */
export function isOffline(): boolean {
  return useConnectivity.getState().status === 'offline';
}
