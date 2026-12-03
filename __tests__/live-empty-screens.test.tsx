/**
 * Live mode with nothing loaded yet (a new doctor, or before the first sync): every screen must
 * render without crashing. Demo builds always have seed data, so screens.test.tsx can't catch a
 * screen that assumes a list has a first item. No backend is needed: the address below refuses
 * connections, so any load a screen starts fails like an outage.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.doMock('../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}));
jest.doMock('../src/navigation/navigation', () => ({
  useNav: () => ({ current: 'x', stack: [], tab: 'home', navigate: jest.fn(), back: jest.fn(), resetTo: jest.fn(), isStatic: false }),
  isDevLaunch: () => true, // splash and loading screens stay put instead of navigating
  devLaunchScreen: () => undefined,
  devLink: { active: false },
  MAIN: 'main',
  routes: { aliases: {}, tabRoots: new Set() },
  resetAction: jest.fn(),
}));

const { DOCTOR_SCREENS } = require('../src/navigation/registry') as typeof import('../src/navigation/registry');
const { LIVE } = require('../src/services/config') as typeof import('../src/services/config');

describe('live mode, nothing loaded: every screen renders', () => {
  it('runs in live mode', () => expect(LIVE).toBe(true));

  it.each(DOCTOR_SCREENS.map((d) => [d.id, d.Component] as const))('%s', async (_id, Component) => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<Component />);
    });
    expect(renderer.toJSON()).toBeTruthy();
    await act(async () => renderer.unmount());
  });
});

describe('live mode, nothing loaded: no demo data', () => {
  it('starts every store empty, never seeded', () => {
    const { useAppointments } = require('../src/store/appointments') as typeof import('../src/store/appointments');
    const { useRecords } = require('../src/store/records') as typeof import('../src/store/records');
    const { usePrescriptions } = require('../src/store/prescriptions') as typeof import('../src/store/prescriptions');
    const { useEarnings } = require('../src/store/earnings') as typeof import('../src/store/earnings');
    const { useBank } = require('../src/store/bank') as typeof import('../src/store/bank');
    const { useNotifications } = require('../src/store/notifications') as typeof import('../src/store/notifications');
    const { useSupport } = require('../src/store/support') as typeof import('../src/store/support');
    const { useDoctor } = require('../src/store/doctor') as typeof import('../src/store/doctor');
    const { useVerification } = require('../src/store/verification') as typeof import('../src/store/verification');
    const { useAvailability } = require('../src/store/availability') as typeof import('../src/store/availability');
    const { useConsultation } = require('../src/store/consultation') as typeof import('../src/store/consultation');
    expect(useAppointments.getState().appointments).toEqual([]);
    expect(useAppointments.getState().pendingActions).toEqual([]);
    expect(useRecords.getState().patients).toEqual([]);
    expect(useRecords.getState().reportDetails).toEqual({});
    expect(usePrescriptions.getState().summaries).toEqual([]);
    expect(usePrescriptions.getState().drafts).toEqual({});
    expect(useEarnings.getState().rows).toEqual([]);
    expect(useBank.getState().hasAccount).toBe(false);
    expect(useBank.getState().bank.account).toBe('');
    expect(useNotifications.getState().items).toEqual([]);
    expect(useSupport.getState().tickets).toEqual([]);
    expect(useDoctor.getState().profile.name).toBe('');
    expect(useDoctor.getState().qualifications).toEqual([]);
    expect(useVerification.getState().documents).toEqual([]);
    expect(useVerification.getState().submitted).toBe('');
    expect(useAvailability.getState().blocked).toEqual([]);
    expect(useAvailability.getState().week.every((d) => !d.on)).toBe(true);
    expect(useConsultation.getState().drafts).toEqual({});
  });

  it('a report opened without a choice asks the server for nothing (never the demo report)', async () => {
    const { ReportDetailScreen } = require('../src/screens/reports') as typeof import('../src/screens/reports');
    const { useSelection } = require('../src/store/selection') as typeof import('../src/store/selection');
    useSelection.getState().reset();
    const fetchSpy = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    const before = (global as any).fetch;
    (global as any).fetch = fetchSpy;
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<ReportDetailScreen />);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(JSON.stringify(renderer.toJSON())).toContain('No report was chosen');
    await act(async () => renderer.unmount());
    (global as any).fetch = before;
  });
});
