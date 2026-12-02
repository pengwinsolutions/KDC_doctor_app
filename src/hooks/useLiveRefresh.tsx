/**
 * Live builds: keeps a list screen current while the doctor looks at it.
 *
 * - Polls `load` every `everyMs` while the screen is focused and the app is in the foreground
 *   (stops when the doctor moves to another screen or the app goes to the background).
 * - Reloads when the screen comes back into focus (not on first mount: the data is already loaded).
 * - Pull-to-refresh: `refreshControl` goes on the screen's scroller.
 *
 * Demo builds: nothing (the seed data never changes on its own).
 */
import React from 'react';
import { AppState, RefreshControl } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { LIVE } from '../services/config';
import { showToast } from '../store/toast';

export const POLL_MS = 45_000;

/** Focus of the screen this hook sits in; always focused outside a navigator (tests, previews). */
export function useScreenFocus(): boolean {
  const navigation = React.useContext(NavigationContext);
  const [focused, setFocused] = React.useState(() => navigation?.isFocused() ?? true);
  React.useEffect(() => {
    if (!navigation) return;
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);
  return focused;
}

export function useForeground(): boolean {
  const [active, setActive] = React.useState(() => AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

export function useLiveRefresh(load: () => Promise<unknown>, everyMs = POLL_MS) {
  const focused = useScreenFocus();
  const foreground = useForeground();
  const [refreshing, setRefreshing] = React.useState(false);
  const loadRef = React.useRef(load);
  loadRef.current = load;
  const busy = React.useRef(false);

  /** One reload at a time; a background reload fails quietly (the next tick tries again). */
  const run = React.useCallback(async (quiet: boolean) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await loadRef.current();
    } catch (e) {
      if (!quiet) showToast(e instanceof Error ? e.message : 'Couldn’t refresh', 'critical');
    } finally {
      busy.current = false;
    }
  }, []);

  // Back on this screen: catch up at once. (Returning from the background is handled app-wide.)
  const wasFocused = React.useRef(focused);
  React.useEffect(() => {
    if (LIVE && focused && !wasFocused.current) void run(true);
    wasFocused.current = focused;
  }, [focused, run]);

  const active = LIVE && focused && foreground;
  React.useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void run(true), everyMs);
    return () => clearInterval(timer);
  }, [active, everyMs, run]);

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    await run(false);
    setRefreshing(false);
  }, [run]);

  const refreshControl = LIVE ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined;
  return { refreshing, onRefresh, refreshControl };
}
