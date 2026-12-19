/**
 * Clinic information, live: typing a 6-digit PIN code fills an empty city from GET /geo/pincode/:pin,
 * only when GET /config/public says `addressAutofill`; a typed city is never overwritten, and a
 * 503 (Google not set up) or a config outage leaves the form for manual entry, silently.
 */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.doMock('../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.test/api/v1', timeoutMs: 2000 },
  LIVE: true,
}));
jest.doMock('../src/navigation/navigation', () => ({
  useNav: () => ({ current: 'x', stack: [], tab: 'home', navigate: jest.fn(), back: jest.fn(), resetTo: jest.fn(), isStatic: false }),
  isDevLaunch: () => true,
  devLaunchScreen: () => undefined,
  devLink: { active: false },
  MAIN: 'main',
  routes: { aliases: {}, tabRoots: new Set() },
  resetAction: jest.fn(),
}));

const { ClinicScreen } = require('../src/screens/profile') as typeof import('../src/screens/profile');
const { useDoctor } = require('../src/store/doctor') as typeof import('../src/store/doctor');
const { useSession } = require('../src/store/session') as typeof import('../src/store/session');

type Reply = { status: number; json?: unknown };
let replies: Record<string, Reply> = {};
const calls: string[] = [];

beforeEach(() => {
  replies = {};
  calls.length = 0;
  useSession.setState({ token: 'ok' });
  (global as any).fetch = jest.fn(async (url: string) => {
    const path = url.replace('https://api.test/api/v1/', '');
    calls.push(path);
    const key = Object.keys(replies).find((k) => path.startsWith(k));
    const r = key ? replies[key] : { status: 404, json: { code: 404, message: 'Not found' } };
    return { status: r.status, headers: { get: () => 'application/json' }, json: async () => r.json ?? null };
  });
});

const PIN_FOUND = { status: 200, json: { code: 200, data: { line: '', area: 'Banjara Hills', city: 'Hyderabad', state: 'Telangana', pincode: '500034', lat: 17.4, lng: 78.4, formatted: 'Banjara Hills, Hyderabad 500034', areas: ['Banjara Hills'] } } };
const CONFIG_ON = { status: 200, json: { code: 200, data: { addressAutofill: true } } };

async function typePin(city: string) {
  useDoctor.setState((s) => ({ profile: { ...s.profile, city, pin: '' } }));
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(<ClinicScreen />);
  });
  const inputs = () => renderer.root.findAll((n) => (n.type as unknown) === 'TextInput');
  const pin = () => inputs().find((n) => n.props.inputMode === 'numeric' && n.props.maxLength !== 10)!;
  const cityValue = () => inputs()[inputs().indexOf(pin()) - 1].props.value;
  await act(async () => {
    pin().props.onChangeText('500034');
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  const value = cityValue();
  await act(async () => renderer.unmount());
  return value;
}

describe('clinic address auto-fill, live', () => {
  // Runs first: a failed config read isn't cached, so the later tests read it again.
  it('config unreachable: no lookup, the city stays for manual entry', async () => {
    replies['config/public'] = { status: 500 };
    replies['geo/pincode'] = PIN_FOUND;
    expect(await typePin('')).toBe('');
    expect(calls.some((c) => c.startsWith('geo/'))).toBe(false);
  });

  it('fills an empty city from the PIN code', async () => {
    replies['config/public'] = CONFIG_ON;
    replies['geo/pincode'] = PIN_FOUND;
    expect(await typePin('')).toBe('Hyderabad');
    expect(calls).toContain('geo/pincode/500034');
  });

  it('never overwrites a city the doctor already has', async () => {
    replies['geo/pincode'] = PIN_FOUND;
    expect(await typePin('Secunderabad')).toBe('Secunderabad');
    expect(calls.some((c) => c.startsWith('geo/'))).toBe(false);
  });

  it('503 (auto-fill not set up): silently left for manual entry', async () => {
    replies['geo/pincode'] = { status: 503, json: { code: 503, message: 'Address auto-fill isn’t set up' } };
    expect(await typePin('')).toBe('');
    expect(calls).toContain('geo/pincode/500034');
  });
});
