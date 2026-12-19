import React, { useEffect, useState } from 'react';
import { LIVE } from '../services/config';
import { setSessionEndedHandler } from '../services/live/http';
import { clearAll, syncAll, syncOne } from '../services/live/sync';
import { startPush, stopPush, type PushRoute } from '../notifications/push';
import { apptOf, selectAppointment } from '../store/flows';
import { useSelection } from '../store/selection';
import { useSession } from '../store/session';
import { showToast } from '../store/toast';
import { AppState, Linking, StatusBar } from 'react-native';
import { foregroundSync } from '../services/live/refresh';
import { onReconnect, watchConnectivity } from '../store/connectivity';
import { OfflineHost } from '../components/ui/Offline';
import {
  CommonActions,
  createNavigationContainerRef,
  NavigationContainer,
  type ParamListBase,
  StackActions,
  useIsFocused,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { InTabs } from '../components/ui/Nav';
import { DoctorNavBar as BottomNavBar } from '../components/doctor';
import { DOCTOR_SCREENS as SCREENS } from './registry';

const ALIASES: Record<string, string> = {};
import type { ScreenDef } from './types';
import { devLaunchScreen, MAIN, resetAction, routes, type TabId, devLink } from './navigation';

const TAB_OF_SCREEN: Record<string, TabId> = {
  'dr-home': 'home',
  'dr-appointments': 'appointments',
  'dr-patients': 'patients',
  'dr-earnings': 'earnings',
  'dr-profile': 'profile',
};

routes.aliases = ALIASES;
routes.tabRoots = new Set(Object.keys(TAB_OF_SCREEN));

function withStatusBar(def: ScreenDef) {
  const Component = def.Component;
  return function ScreenRoute() {
    const focused = useIsFocused();
    return (
      <>
        {focused && (
          <StatusBar
            barStyle={def.statusTone === 'light' ? 'light-content' : 'dark-content'}
          />
        )}
        <Component />
      </>
    );
  };
}

const ROUTES = SCREENS.map((def) => ({ def, component: withStatusBar(def) }));
const STACK_ROUTES = ROUTES.filter((r) => !routes.tabRoots.has(r.def.id));
const TAB_ROUTES = Object.keys(TAB_OF_SCREEN).map((id) => ROUTES.find((r) => r.def.id === id)!);

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MainTabs() {
  return (
    <InTabs.Provider value={true}>
      <Tab.Navigator
        screenOptions={{ headerShown: false }}
        tabBar={({ state, navigation }) => (
          <BottomNavBar
            active={TAB_OF_SCREEN[state.routes[state.index].name]}
            onSelect={(t) => navigation.navigate(ALIASES[t.screen] ?? t.screen)}
          />
        )}
      >
        {TAB_ROUTES.map((r) => (
          <Tab.Screen key={r.def.id} name={r.def.id} component={r.component} />
        ))}
      </Tab.Navigator>
    </InTabs.Provider>
  );
}

export const navigationRef = createNavigationContainerRef<ParamListBase>();

/**
 * Development: `kdcdoctor://s/<screen-id>` opens any screen for QA captures.
 * Release: `kdcdoctor://<tab-screen>` opens a tab root only, the same way a tapped push does:
 * it waits until the doctor is signed in and loaded, so it never skips sign-in.
 */
function useDevDeepLink() {
  useEffect(() => {
    if (!__DEV__) {
      const openRelease = (url?: string | null) => {
        const id = url?.match(/^kdcdoctor:\/\/([\w-]+)\/?$/)?.[1];
        if (id && routes.tabRoots.has(ALIASES[id] ?? id)) openPush({ screen: id });
      };
      void Linking.getInitialURL().then(openRelease).catch(() => undefined);
      const sub = Linking.addEventListener('url', (e) => openRelease(e.url));
      return () => sub.remove();
    }
    const open = (url: string | null) => {
      const id = url?.match(/:\/\/s\/([\w-]+)/)?.[1];
      if (id && navigationRef.isReady()) {
        devLink.active = true;
        navigationRef.dispatch(resetAction(id));
      }
    };
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, []);
}

/** Development only: `simctl launch ... -kdcScreen <id>` starts on a screen for QA. */
function openDevLaunchScreen() {
  const id = devLaunchScreen();
  if (id) navigationRef.dispatch(resetAction(id));
}

/** Live: when the session can't continue (signed out elsewhere, deactivated), back to sign-in. */
function useSessionEnded() {
  useEffect(() => {
    if (!LIVE) return;
    setSessionEndedHandler(() => {
      clearAll();
      useSession.setState({ token: null });
      showToast('Your session has ended. Please sign in again.', 'critical');
      if (navigationRef.isReady()) navigationRef.dispatch(resetAction('dr-login'));
    });
  }, []);
}

/** Screens before the doctor's day is loaded: a tapped push waits until the app is past them. */
const BOOT_SCREENS = new Set(['dr-splash', 'dr-welcome', 'dr-login', 'dr-register', 'dr-otp', 'dr-st-loading']);
let pendingPush: PushRoute | null = null;

async function openPushRoute(route: PushRoute) {
  if (route.apptId) {
    // A new booking or a patient just in the waiting room may not be in the schedule yet.
    if (!apptOf(route.apptId)) await syncOne('schedule').catch(() => undefined);
    selectAppointment(route.apptId);
  }
  if (route.reportId) useSelection.getState().select({ reportId: route.reportId });
  if (route.ticketId) useSelection.getState().select({ ticketId: route.ticketId });
  if (!navigationRef.isReady()) return;
  const target = ALIASES[route.screen] ?? route.screen;
  if (routes.tabRoots.has(target)) navigationRef.dispatch(CommonActions.navigate(MAIN, { screen: target }));
  else navigationRef.dispatch(StackActions.push(target));
}

/** Opens a tapped push now, or once sign-in and loading are done (a push that launched the app). */
function openPush(route: PushRoute) {
  const current = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
  if (!current || BOOT_SCREENS.has(current)) pendingPush = route;
  else void openPushRoute(route);
}

function flushPendingPush() {
  const current = navigationRef.getCurrentRoute()?.name;
  if (!pendingPush || !current || BOOT_SCREENS.has(current)) return;
  const route = pendingPush;
  pendingPush = null;
  void openPushRoute(route);
}

/** Live, signed in: push notifications on (a no-op until Firebase is configured for the build). */
function usePush() {
  const signedIn = useSession((s) => Boolean(s.token));
  useEffect(() => {
    if (!LIVE || !signedIn) return;
    void startPush(openPush);
    return () => {
      // Signed out or the session ended: stop listening (sign-out already removed the device).
      pendingPush = null;
      void stopPush(null);
    };
  }, [signedIn]);
}

/**
 * Live, signed in: back from the background, the stores reload (and "today" moves on after
 * midnight). Not on the sign-in and loading screens, which load by themselves.
 */
function useForegroundSync() {
  const signedIn = useSession((s) => Boolean(s.token));
  useEffect(() => {
    if (!LIVE || !signedIn) return;
    let last = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      const resumed = next === 'active' && last !== 'active';
      last = next;
      if (!resumed) return;
      const current = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
      if (!current || BOOT_SCREENS.has(current)) return;
      void foregroundSync();
    });
    return () => sub.remove();
  }, [signedIn]);
}

/** Live calls: going offline there shows a slim banner, never a screen over the call. */
const CALL_SCREENS = new Set(['dr-video-call', 'dr-audio-call', 'dr-st-video-lost', 'dr-st-audio-lost']);

/**
 * Connectivity for the whole app: NetInfo is watched from launch, and back online the stores
 * catch up at once (live, signed in, past the loading screens, which load by themselves). A
 * launch that failed offline and landed on the error screen starts loading again.
 */
function useConnectivitySync() {
  useEffect(() => watchConnectivity(), []);
  useEffect(
    () =>
      onReconnect(() => {
        if (!LIVE || !useSession.getState().token || !navigationRef.isReady()) return;
        const current = navigationRef.getCurrentRoute()?.name;
        if (!current || BOOT_SCREENS.has(current)) return;
        if (current === 'dr-st-api-error') navigationRef.dispatch(resetAction('dr-st-loading'));
        else void syncAll().catch(() => undefined);
      }),
    [],
  );
}

export function RootNavigator() {
  useDevDeepLink();
  useSessionEnded();
  usePush();
  useForegroundSync();
  useConnectivitySync();
  const [route, setRoute] = useState<string | undefined>();
  const trackRoute = () => setRoute(navigationRef.getCurrentRoute()?.name);
  const onReady = () => {
    openDevLaunchScreen();
    trackRoute();
  };
  const onStateChange = () => {
    trackRoute();
    flushPendingPush();
  };
  return (
    <>
      <NavigationContainer ref={navigationRef} onReady={onReady} onStateChange={onStateChange}>
        <Stack.Navigator initialRouteName="dr-splash" screenOptions={{ headerShown: false }}>
          <Stack.Screen name={MAIN} component={MainTabs} />
          {STACK_ROUTES.map((r) => (
            <Stack.Screen key={r.def.id} name={r.def.id} component={r.component} />
          ))}
        </Stack.Navigator>
      </NavigationContainer>
      <OfflineHost onCall={Boolean(route && CALL_SCREENS.has(route))} />
    </>
  );
}
