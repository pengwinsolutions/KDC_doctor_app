/**
 * Live mode, no backend (fetch is stubbed): the audit fixes for patient safety and honest results.
 * - Screens never fall back to another patient's appointment or record.
 * - Opening an appointment loads the patient's allergies, conditions and current medicines.
 * - Duty, no-show and cancel report success only once the server agreed.
 * - Notifications mark exactly the ones given as read; vitals match the server's formats;
 *   prescriptions outside a consultation are explained, not drafted; follow-ups start off.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.doMock('../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.test/api/v1', timeoutMs: 2000 },
  LIVE: true,
}));

const { useSession } = require('../src/store/session') as typeof import('../src/store/session');
const { useAppointments } = require('../src/store/appointments') as typeof import('../src/store/appointments');
const { useRecords } = require('../src/store/records') as typeof import('../src/store/records');
const { useSelection } = require('../src/store/selection') as typeof import('../src/store/selection');
const { useConsultation } = require('../src/store/consultation') as typeof import('../src/store/consultation');
const { useToastStore } = require('../src/store/toast') as typeof import('../src/store/toast');
const { useVerification } = require('../src/store/verification') as typeof import('../src/store/verification');
const { usePrescriptions } = require('../src/store/prescriptions') as typeof import('../src/store/prescriptions');
const { useCurrentAppointment, useCurrentPatient } = require('../src/store/context') as typeof import('../src/store/context');
const { loadAppointment } = require('../src/services/live/sync-schedule') as typeof import('../src/services/live/sync-schedule');
const { useAppointmentGate } = require('../src/components/doctor/RecordGate') as typeof import('../src/components/doctor/RecordGate');
const { liveNotificationsService } = require('../src/services/live/notifications') as typeof import('../src/services/live/notifications');
const { toDevice } = require('../src/services/live/sessions') as typeof import('../src/services/live/sessions');
const { statementPdfPath } = require('../src/services/live/earnings') as typeof import('../src/services/live/earnings');
const { vitalsSchema } = require('../src/validation/schemas') as typeof import('../src/validation/schemas');
const flows = require('../src/store/flows') as typeof import('../src/store/flows');
import type { Appointment, Patient } from '../src/types';

/* ------------------------------------------------------------ fetch stand-in */

type Reply = { status: number; json?: unknown };
let replies: Record<string, Reply[]> = {};
const calls: { url: string; method: string; body: unknown }[] = [];
const reply = (pathPrefix: string, ...r: Reply[]) => (replies[pathPrefix] = [...(replies[pathPrefix] ?? []), ...r]);
const ok = (data: unknown): Reply => ({ status: 200, json: { code: 200, data } });
const refused = (status: number, message: string): Reply => ({ status, json: { code: status, message } });
const called = (part: string) => calls.filter((c) => c.url.includes(part));

beforeEach(() => {
  replies = {};
  calls.length = 0;
  useSession.setState({ token: 'ok' });
  useToastStore.setState({ current: null } as never);
  (global as any).fetch = jest.fn(async (url: string, init: { method?: string; body?: string }) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    const path = url.replace('https://api.test/api/v1/', '');
    const key = Object.keys(replies)
      .sort((a, b) => b.length - a.length)
      .find((k) => path.startsWith(k));
    const r = key ? (replies[key].length > 1 ? replies[key].shift()! : replies[key][0]) : { status: 404, json: { code: 404, message: 'Not found' } };
    return {
      status: r.status,
      headers: { get: (h: string) => (h.toLowerCase() === 'content-type' ? 'application/json' : null) },
      json: async () => r.json ?? null,
    };
  });
});

const appt = (id: string, patientId: string, extra: Partial<Appointment> = {}): Appointment => ({
  id,
  patientId,
  mode: 'video',
  time: '10:00 AM',
  endTime: '10:15 AM',
  date: 'Today',
  dateKey: '2026-12-02',
  status: 'upcoming',
  reason: '',
  fee: 500,
  isFollowUp: false,
  ...extra,
});
const patient = (id: string, name: string): Patient => ({ id, name, age: 40, gender: 'Male', blood: '—', mobileMasked: '', city: '', conditions: [], allergies: [], lastConsult: '—', consults: 0, since: '' });

/** Renders a hook and returns its latest value. */
function probe<T>(hook: () => T): { current: () => T; unmount: () => void } {
  let value: T;
  function Probe() {
    value = hook();
    return <Text>probe</Text>;
  }
  let r: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(<Probe />);
  });
  return { current: () => value, unmount: () => act(() => r.unmount()) };
}

const detail = (code: string, memberId: number, medical: unknown) => ({
  code,
  status: 'confirmed',
  mode: 'video',
  date: '2026-12-02',
  time: '10:00',
  endTime: '10:15',
  startsAt: '2026-12-02T04:30:00.000Z',
  isFollowUp: false,
  reason: 'Fever',
  lateMinutes: null,
  prescriptionCode: null,
  patient: { memberId, name: 'Asha Rao', age: 34, gender: 'female', relation: 'self' },
  fee: 600,
  requested: false,
  medical,
  history: [],
});

/* -------------------------------------------------- never the wrong patient */

describe('the current appointment and patient, live', () => {
  beforeEach(() => {
    useAppointments.setState({ appointments: [appt('KDC-AP-1', '11'), appt('KDC-AP-2', '22')] });
    useRecords.setState({ patients: [patient('11', 'First Patient'), patient('22', 'Second Patient')] });
  });

  it('is blank, never another patient’s, when the selected one isn’t loaded', () => {
    useSelection.getState().select({ apptId: 'KDC-AP-OLD', patientId: '99' });
    const a = probe(() => useCurrentAppointment());
    const p = probe(() => useCurrentPatient());
    expect(a.current().id).toBe('');
    expect(p.current().id).toBe('');
    a.unmount();
    p.unmount();
  });

  it('is blank when nothing is selected', () => {
    useSelection.getState().reset();
    const a = probe(() => useCurrentAppointment());
    expect(a.current().id).toBe('');
    a.unmount();
  });

  it('is the selected one when it is loaded', () => {
    useSelection.getState().select({ apptId: 'KDC-AP-2', patientId: '22' });
    const a = probe(() => useCurrentAppointment());
    const p = probe(() => useCurrentPatient());
    expect(a.current().id).toBe('KDC-AP-2');
    expect(p.current().name).toBe('Second Patient');
    a.unmount();
    p.unmount();
  });
});

/* ------------------------------------------- allergies before treating */

describe('opening an appointment, live', () => {
  beforeEach(() => {
    useAppointments.setState({ appointments: [] });
    useRecords.setState({ patients: [] });
    useSelection.getState().reset();
  });

  it('loads the patient’s allergies, conditions and current medicines with it', async () => {
    reply('doctor/appointments/KDC-AP-9', ok(detail('KDC-AP-9', 77, { bloodGroup: 'B+', allergies: ['Penicillin'], conditions: ['Asthma'], medications: ['Salbutamol inhaler'] })));
    await loadAppointment('KDC-AP-9', true);
    expect(useAppointments.getState().appointments.map((a) => a.id)).toEqual(['KDC-AP-9']);
    const p = useRecords.getState().patients.find((x) => x.id === '77')!;
    expect(p).toMatchObject({ name: 'Asha Rao', allergies: ['Penicillin'], conditions: ['Asthma'], medications: ['Salbutamol inhaler'], blood: 'B+' });
  });

  it('opens an appointment that isn’t loaded yet (from a notice), and selects its patient', async () => {
    reply('doctor/appointments/KDC-AP-10', ok(detail('KDC-AP-10', 78, { bloodGroup: null, allergies: [], conditions: [], medications: [] })));
    useSelection.getState().select({ apptId: 'KDC-AP-10', patientId: null });
    const gate = probe(() => useAppointmentGate());
    expect(gate.current()).toBe('loading');
    await act(async () => undefined);
    expect(gate.current()).toBe('ready');
    expect(useSelection.getState().patientId).toBe('78');
    gate.unmount();
  });

  it('says not found (never shows another appointment) when the server has none', async () => {
    reply('doctor/appointments/KDC-AP-GONE', refused(404, 'Appointment not found'));
    useAppointments.setState({ appointments: [appt('KDC-AP-1', '11')] });
    useSelection.getState().select({ apptId: 'KDC-AP-GONE' });
    const gate = probe(() => useAppointmentGate());
    await act(async () => undefined);
    expect(gate.current()).toBe('missing');
    gate.unmount();
  });

  it('says not found when nothing was selected', () => {
    const gate = probe(() => useAppointmentGate());
    expect(gate.current()).toBe('missing');
    gate.unmount();
  });
});

/* ------------------------------------------ success only once the server agreed */

describe('schedule actions wait for the server, live', () => {
  beforeEach(() => {
    useAppointments.setState({ appointments: [appt('KDC-AP-5', '11')], onDuty: true });
    reply('doctor/appointments?', ok({ rows: [], total: 0 }));
    reply('doctor/appointments/summary', ok({ date: '2026-12-02' }));
  });

  it('a refused no-show resolves false, keeps the consultation and shows the server’s reason', async () => {
    reply('doctor/appointments/KDC-AP-5/no-show', refused(409, 'You can mark a no-show 10 minutes after the start time (from 10:10 AM).'));
    useConsultation.setState({ active: { apptId: 'KDC-AP-5', startedAt: Date.now() } });
    await expect(flows.markNoShow('KDC-AP-5')).resolves.toBe(false);
    expect(useConsultation.getState().active?.apptId).toBe('KDC-AP-5');
    expect(useToastStore.getState().current).toMatchObject({ tone: 'critical', title: expect.stringContaining('10 minutes') });
  });

  it('a recorded no-show resolves true', async () => {
    reply('doctor/appointments/KDC-AP-5/no-show', ok({}));
    await expect(flows.markNoShow('KDC-AP-5')).resolves.toBe(true);
  });

  it('cancelling sends the doctor’s reason, and resolves false when refused', async () => {
    reply('doctor/appointments/KDC-AP-5/cancel', ok({}));
    await expect(flows.cancelAppointment('KDC-AP-5', 'Unwell')).resolves.toBe(true);
    expect(called('/cancel')[0].body).toEqual({ reason: 'Unwell' });
    replies['doctor/appointments/KDC-AP-5/cancel'] = [refused(409, 'An in-progress appointment can’t be cancelled.')];
    await expect(flows.cancelAppointment('KDC-AP-5', 'Unwell')).resolves.toBe(false);
  });

  it('going off duty resolves false and switches back when refused', async () => {
    reply('doctor/duty', refused(500, 'Server error'));
    useVerification.setState({ status: 'approved' });
    await expect(flows.setOnDuty(false)).resolves.toBe(false);
    expect(useAppointments.getState().onDuty).toBe(true);
  });
});

/* ------------------------------------------------------------ the rest */

describe('notifications, live', () => {
  it('marks exactly the ones given as read (never the whole inbox)', async () => {
    reply('me/notifications/bulk', ok({ done: 5, failed: [], unread: 2 }));
    await liveNotificationsService.markRead(['1', '2', '3', '4', '5']);
    expect(called('read-all')).toHaveLength(0);
    expect(called('me/notifications/bulk')[0].body).toEqual({ ids: [1, 2, 3, 4, 5], action: 'read' });
  });
});

describe('vitals, as the server checks them', () => {
  const base = { bp: '', pulse: '', weight: '', spo2: '' };
  it('refuses decimals in pulse and SpO₂, and weight past one decimal', () => {
    expect(vitalsSchema.safeParse({ ...base, pulse: '72.5' }).success).toBe(false);
    expect(vitalsSchema.safeParse({ ...base, spo2: '97.5' }).success).toBe(false);
    expect(vitalsSchema.safeParse({ ...base, weight: '72.55' }).success).toBe(false);
    expect(vitalsSchema.safeParse({ ...base, pulse: '72', spo2: '98', weight: '72.5', bp: '120/80' }).success).toBe(true);
  });
});

describe('prescribing outside a consultation, live', () => {
  it('explains instead of opening a draft the server would refuse', () => {
    useAppointments.setState({ appointments: [appt('KDC-AP-7', '11', { status: 'completed' })] });
    expect(flows.startPrescriptionFor('11')).toBe(false);
    expect(useToastStore.getState().current).toMatchObject({ title: 'Prescriptions are written during a consultation' });
    expect(usePrescriptions.getState().drafts['pt:11']).toBeUndefined();
  });

  it('opens the consultation’s draft, with no follow-up unless the doctor adds one', () => {
    reply('doctor/consultations', ok(null));
    useAppointments.setState({ appointments: [appt('KDC-AP-8', '11', { status: 'in-progress' })] });
    expect(flows.startPrescriptionFor('11')).toBe(true);
    expect(usePrescriptions.getState().drafts['KDC-AP-8']?.followUp.required).toBe(false);
  });
});

describe('signed-in devices and statements, live', () => {
  it('names this device first and the others by when they were last used', () => {
    const now = new Date('2026-12-02T10:00:00');
    expect(toDevice({ id: 1, platform: 'android', appVersion: '1.2.0', ip: null, userAgent: null, createdAt: '2026-11-01T00:00:00Z', lastUsedAt: now.toISOString(), current: true }, now)).toMatchObject({ name: 'Android phone · app 1.2.0', detail: 'This device · Active now', current: true });
    expect(toDevice({ id: 2, platform: null, appVersion: null, ip: null, userAgent: 'Mozilla/5.0', createdAt: '2026-11-01T00:00:00Z', lastUsedAt: '2026-11-20T08:00:00', current: false }, now)).toMatchObject({ name: 'Web browser', current: false });
  });

  it('opens the month’s statement PDF', () => {
    expect(statementPdfPath('September 2026')).toBe('doctor/statements/2026-09/pdf');
  });
});
