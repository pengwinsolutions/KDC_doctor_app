/**
 * Live mode, no backend (fetch is stubbed): a prescription is only shown or sent for the visit the
 * doctor opened, what can be sent matches the server, and support works with no ticket or sign-in.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockBack = jest.fn();
jest.doMock('../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.test/api/v1', timeoutMs: 2000 },
  LIVE: true,
}));
jest.doMock('../src/navigation/navigation', () => ({
  useNav: () => ({ current: 'x', stack: [], tab: 'home', navigate: mockNavigate, back: mockBack, resetTo: jest.fn(), isStatic: false }),
  isDevLaunch: () => true,
  devLaunchScreen: () => undefined,
  devLink: { active: false },
  MAIN: 'main',
  routes: { aliases: {}, tabRoots: new Set() },
  resetAction: jest.fn(),
}));

const { useSession } = require('../src/store/session') as typeof import('../src/store/session');
const { useAppointments } = require('../src/store/appointments') as typeof import('../src/store/appointments');
const { useConsultation } = require('../src/store/consultation') as typeof import('../src/store/consultation');
const { usePrescriptions } = require('../src/store/prescriptions') as typeof import('../src/store/prescriptions');
const { useRecords } = require('../src/store/records') as typeof import('../src/store/records');
const { useSelection } = require('../src/store/selection') as typeof import('../src/store/selection');
const { useSupport } = require('../src/store/support') as typeof import('../src/store/support');
const { useToastStore } = require('../src/store/toast') as typeof import('../src/store/toast');
const flows = require('../src/store/flows') as typeof import('../src/store/flows');
const { pullServerDraft } = require('../src/services/live/flows-records') as typeof import('../src/services/live/flows-records');
const { toPatient } = require('../src/services/live/sync-records') as typeof import('../src/services/live/sync-records');
const { ageSex } = require('../src/utils/name') as typeof import('../src/utils/name');
const { TODAY_KEY } = require('../src/utils/date') as typeof import('../src/utils/date');
const Rx = require('../src/screens/prescription') as typeof import('../src/screens/prescription');
const Patients = require('../src/screens/patients') as typeof import('../src/screens/patients');
const Appts = require('../src/screens/appointments') as typeof import('../src/screens/appointments');
const Consult = require('../src/screens/consultation') as typeof import('../src/screens/consultation');
const Prof = require('../src/screens/profile') as typeof import('../src/screens/profile');
import type { Appointment, Patient, Prescription } from '../src/types';

let replies: Record<string, unknown> = {};
const calls: { path: string; method: string; body: any }[] = [];
const ok = (data: unknown) => ({ code: 200, data });

const appt = (id: string, patientId: string, status: Appointment['status'] = 'in-progress'): Appointment => ({
  id, patientId, mode: 'video', time: '10:00 AM', endTime: '10:15 AM', date: 'Today', dateKey: TODAY_KEY, status, reason: '', fee: 500, isFollowUp: false,
});
const patient = (id: string, name: string): Patient => ({ id, name, age: 40, gender: 'Male', blood: 'O+', mobileMasked: '', city: '', conditions: [], allergies: [], lastConsult: '—', consults: 1, since: '' });
const rx = (apptId: string, patientId: string, extra: Partial<Prescription> = {}): Prescription => ({
  key: apptId, id: `draft-${apptId}`, patientId, apptId, date: '1 Dec 2026', diagnosis: ['Fever'], medicines: [], advice: [], investigations: [],
  followUp: { required: false, date: '', mode: 'video', note: '' }, status: 'draft', ...extra,
});
const serverRx = (apptId: string, memberId: number, extra: object = {}) => ({
  code: 'KDC-RX-S1', status: 'draft', active: false, appointmentCode: apptId, mode: 'video', patient: { memberId, name: 'X' }, diagnosis: [], items: [], advice: [], investigations: ['CBC'],
  followUp: { required: false, date: null, mode: null, note: null }, issuedAt: null, conflicts: [], ...extra,
});

const open: ReactTestRenderer.ReactTestRenderer[] = [];
const textOf = (n: any): string => (typeof n === 'string' ? n : Array.isArray(n) ? n.map(textOf).join('') : n?.children ? textOf(n.children) : '');
async function show(el: React.ReactElement) {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(el);
  });
  open.push(r);
  const button = (label: string) =>
    r.root.findAll((n) => typeof n.type !== 'string' && (Boolean(n.props.onPress) || Boolean(n.props.onClick)) && (n.props.accessibilityLabel === label || n.props['aria-label'] === label || allText(n) === label))[0];
  return {
    text: () => textOf(r.toJSON()),
    has: (label: string) => Boolean(button(label)),
    press: async (label: string) => {
      const b = button(label);
      if (!b) throw new Error(`no button "${label}"`);
      await act(async () => {
        await (b.props.onPress ?? b.props.onClick)();
      });
    },
  };
}
const allText = (n: ReactTestRenderer.ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : allText(c))).join('');

beforeEach(() => {
  replies = {};
  calls.length = 0;
  mockNavigate.mockClear();
  mockBack.mockClear();
  useSession.setState({ token: 'ok' });
  useToastStore.setState({ current: null } as never);
  useConsultation.setState({ drafts: {}, active: null });
  useAppointments.setState({ appointments: [appt('KDC-AP-A', '1'), appt('KDC-AP-B', '2')] });
  useRecords.setState({ patients: [patient('1', 'Asha Rao'), patient('2', 'Bala Iyer')], history: [] });
  usePrescriptions.setState({ drafts: {}, docs: {}, summaries: [] });
  useSelection.getState().reset();
  (global as any).fetch = jest.fn(async (url: string, init: { method?: string; body?: string }) => {
    const path = url.replace('https://api.test/api/v1/', '');
    const method = init.method ?? 'GET';
    calls.push({ path, method, body: init.body ? JSON.parse(init.body) : undefined });
    const r = replies[`${method} ${path}`];
    return { status: r ? 200 : 404, headers: { get: () => 'application/json' }, json: async () => r ?? { code: 404, message: 'Not found' } };
  });
});
afterEach(async () => {
  await act(async () => open.splice(0).forEach((r) => r.unmount()));
});

describe('only the visit the doctor opened', () => {
  it('a past visit without a prescription opens nothing', async () => {
    usePrescriptions.setState({ drafts: { 'KDC-AP-B': rx('KDC-AP-B', '2', { status: 'sent' }) } });
    flows.selectAppointment('KDC-AP-B');
    flows.selectPatient('1');
    expect(useSelection.getState()).toMatchObject({ patientId: '1', rxKey: null, viewRxId: null });
    useRecords.setState({ history: [{ id: 'h1', patientId: '1', date: '1 Dec 2026', mode: 'video', summary: 'Review', duration: '10 min', rxId: '' }] });
    const h = await show(<Patients.PatientHistoryScreen />);
    expect(h.text()).toContain('No prescription');
    expect(h.text()).not.toContain('View');
  });

  it('one that isn’t loaded never shows another patient’s draft', async () => {
    usePrescriptions.setState({ drafts: { 'KDC-AP-B': rx('KDC-AP-B', '2', { advice: ['Rest well'] }) } });
    useSelection.getState().select({ rxKey: 'KDC-AP-B', viewRxId: 'KDC-RX-GONE' });
    const h = await show(<Rx.ReviewPrescriptionScreen />);
    expect(h.text()).toContain('Prescription not found');
    expect(h.text()).not.toContain('Bala Iyer');
    expect(h.has('Send Prescription')).toBe(false);
  });

  it('stays on its own visit when a notification selects another one, and sends that', async () => {
    usePrescriptions.setState({ drafts: { 'KDC-AP-A': rx('KDC-AP-A', '1', { diagnosis: [], investigations: ['CBC'] }), 'KDC-AP-B': rx('KDC-AP-B', '2', { advice: ['Rest well'] }) } });
    replies['PUT doctor/consultations/KDC-AP-A/prescription'] = ok({ code: 'KDC-RX-1', conflicts: [] });
    replies['POST doctor/consultations/KDC-AP-A/prescription/issue'] = ok({ code: 'KDC-RX-1', issuedAt: '2026-12-01T05:00:00.000Z' });
    flows.selectAppointment('KDC-AP-A');
    const h = await show(<Rx.ReviewPrescriptionScreen />);
    act(() => flows.selectAppointment('KDC-AP-B'));
    expect(h.text()).toContain('Asha Rao');
    // Tests only, no diagnosis: asks first, then sends.
    await h.press('Send Prescription');
    expect(calls.some((c) => c.path.endsWith('/issue'))).toBe(false);
    await h.press('Skip & send prescription');
    expect(calls.filter((c) => c.method !== 'GET').map((c) => c.path)).toEqual(['doctor/consultations/KDC-AP-A/prescription', 'doctor/consultations/KDC-AP-A/prescription/issue']);
    expect(calls.find((c) => c.method === 'PUT')!.body).toMatchObject({ items: [], investigations: ['CBC'] });
    expect(mockNavigate).toHaveBeenCalledWith('dr-rx-sent');
    expect(useSelection.getState()).toMatchObject({ rxKey: 'KDC-AP-A', patientId: '1' });
    expect(usePrescriptions.getState().drafts['KDC-AP-B'].status).toBe('draft');
  });

  it('notes are saved to the visit they were opened for', async () => {
    useConsultation.setState({ drafts: { 'KDC-AP-A': { key: 'KDC-AP-A', chiefComplaint: 'Fever', symptoms: [], observations: '', assessment: '', diagnosis: ['Flu'], advice: [], vitals: { bp: '', pulse: '', weight: '', spo2: '' } } } });
    replies['PUT doctor/consultations/KDC-AP-A/notes'] = ok({});
    flows.selectAppointment('KDC-AP-A');
    const h = await show(<Consult.NotesScreen />);
    act(() => flows.selectAppointment('KDC-AP-B'));
    await h.press('Save draft');
    expect(calls.filter((c) => c.method !== 'GET').map((c) => c.path)).toEqual(['doctor/consultations/KDC-AP-A/notes']);
    expect(useSelection.getState().apptId).toBe('KDC-AP-A');
  });

  it('a prescription already sent can’t be changed on the phone', () => {
    usePrescriptions.setState({ drafts: { 'KDC-AP-A': rx('KDC-AP-A', '1', { status: 'sent' }) } });
    usePrescriptions.getState().updateDraft('KDC-AP-A', { diagnosis: ['Changed'] });
    expect(usePrescriptions.getState().drafts['KDC-AP-A'].diagnosis).toEqual(['Fever']);
  });
});

describe('what can be sent', () => {
  it('refuses an empty prescription, as the server does', async () => {
    usePrescriptions.setState({ drafts: { 'KDC-AP-A': rx('KDC-AP-A', '1', { advice: [' '] }) } });
    await expect(flows.sendPrescription('KDC-AP-A')).resolves.toEqual({ ok: false, reason: 'empty' });
    flows.selectAppointment('KDC-AP-A');
    const h = await show(<Rx.CreatePrescriptionScreen />);
    await h.press('Review Prescription');
    expect(h.text()).toContain('Add a medicine, advice or a test');
  });

  it('a follow-up is added to the draft, without completing the visit', async () => {
    usePrescriptions.setState({ drafts: { 'KDC-AP-A': rx('KDC-AP-A', '1', { followUp: { required: true, date: '', mode: 'video', note: '' } }) } });
    flows.selectAppointment('KDC-AP-A');
    const h = await show(<Rx.FollowUpScreen />);
    expect(h.text()).not.toContain('open slots');
    await h.press('Save follow-up');
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(usePrescriptions.getState().drafts['KDC-AP-A'].followUp).toMatchObject({ required: true, scheduled: true });
  });

  it('completing without a prescription warns about what the draft holds', async () => {
    usePrescriptions.setState({ drafts: { 'KDC-AP-A': rx('KDC-AP-A', '1', { investigations: ['CBC'], followUp: { required: true, date: '', mode: 'video', note: '' } }) } });
    flows.selectAppointment('KDC-AP-A');
    const h = await show(<Consult.WorkspaceScreen />);
    await h.press('Complete Consultation');
    expect(h.text()).toContain('won’t get what is in it: tests, a follow-up.');
  });

  it('the saved draft replaces an untouched one, never the doctor’s own changes', async () => {
    replies['GET doctor/consultations/KDC-AP-A/prescription'] = ok(serverRx('KDC-AP-A', 1));
    usePrescriptions.setState({ drafts: { 'KDC-AP-A': rx('KDC-AP-A', '1') } });
    await pullServerDraft('KDC-AP-A');
    expect(usePrescriptions.getState().drafts['KDC-AP-A']).toMatchObject({ investigations: ['CBC'], diagnosis: ['Fever'] });
    usePrescriptions.setState({ drafts: { 'KDC-AP-A': rx('KDC-AP-A', '1', { advice: ['Rest well'] }) } });
    await pullServerDraft('KDC-AP-A');
    expect(usePrescriptions.getState().drafts['KDC-AP-A']).toMatchObject({ investigations: [], advice: ['Rest well'] });
  });

  it('a withdrawn prescription leads to a corrected one for the same visit', async () => {
    usePrescriptions.setState({ docs: { 'KDC-RX-9': rx('KDC-AP-A', '1', { id: 'KDC-RX-9', status: 'sent', cancelled: { at: null, reason: 'Wrong dose' } }) } });
    useAppointments.setState({ appointments: [appt('KDC-AP-A', '1', 'completed')] });
    useSelection.getState().select({ viewRxId: 'KDC-RX-9' });
    const h = await show(<Rx.ReviewPrescriptionScreen />);
    await h.press('Write corrected prescription');
    expect(mockNavigate).toHaveBeenCalledWith('dr-rx-create');
    expect(useSelection.getState()).toMatchObject({ rxKey: 'KDC-AP-A', viewRxId: null });
    expect(usePrescriptions.getState().drafts['KDC-AP-A'].status).toBe('draft');
    // Not offered once a new one has been issued.
    await act(async () => {
      usePrescriptions.setState((s) => ({ docs: { ...s.docs, 'KDC-RX-10': rx('KDC-AP-A', '1', { id: 'KDC-RX-10', status: 'sent' }) } }));
    });
    expect(h.has('Write corrected prescription')).toBe(false);
  });
});

describe('true facts on screen', () => {
  it('the calendar counts and lists every appointment of today', async () => {
    const h0 = Array.from({ length: 6 }, (_, i) => appt(`KDC-AP-${i}`, '1', 'upcoming'));
    useAppointments.setState({ appointments: [...h0, appt('KDC-AP-X', '2', 'cancelled')] });
    const h = await show(<Appts.CalendarScreen />);
    expect(h.text()).toContain('6 appointments');
    expect(h.text().split('Asha Rao')).toHaveLength(7);
    expect(h.text()).not.toContain('Bala Iyer');
  });

  it('gender and age are shown as recorded, or left out', () => {
    const p = (g: string | null, age: number | null) => toPatient({ memberId: 1, name: 'A', age, gender: g, bloodGroup: null, conditions: [], allergies: [], consults: 0, lastSeen: null, next: null });
    expect(ageSex(p('other', 34), true)).toBe('34 yrs · Other');
    expect(ageSex(p('female', 0), true)).toBe('0 yrs · F');
    expect(ageSex(p(null, null))).toBe('');
  });
});

describe('support', () => {
  it('with no ticket yet, chat starts one', async () => {
    useSupport.setState({ tickets: [] });
    const h = await show(<Prof.SupportScreen />);
    await h.press('Chat with support');
    expect(h.text()).toContain('What happened?');
  });

  it('signed out, offers the phone only', async () => {
    useSession.setState({ token: null });
    const h = await show(<Prof.SupportScreen />);
    expect(h.text()).toContain('Call support');
    expect(h.has('Chat with support')).toBe(false);
    expect(h.text()).not.toContain('Create a ticket');
  });

  it('a ticket loads its latest replies and files when opened', async () => {
    useSupport.setState({ tickets: [] });
    useSelection.getState().select({ ticketId: 'KDC-ST-2' });
    replies['GET me/support-tickets/KDC-ST-2'] = ok({ id: 'KDC-ST-2', subject: 'Payout', priority: 'high', status: 'resolved', created: '2026-12-01T05:00:00Z', updated: '2026-12-01T06:00:00Z', thread: [{ id: 1, from: 'support', name: 'KDC+ Support', text: 'Paid today', at: '2026-12-01T06:00:00Z', attachments: [7] }] });
    const h = await show(<Prof.TicketScreen />);
    expect(h.text()).toContain('Paid today');
    expect(h.text()).toContain('Resolved');
    expect(h.text()).toContain('Open attachment');
  });
});

describe('the patient page during a call', () => {
  const { CallPatientScreen } = require('../src/components/doctor/PatientSnapshot') as typeof import('../src/components/doctor/PatientSnapshot');
  const record = (extra: object = {}) => ({
    memberId: 1, name: 'Asha Rao', age: 40, gender: 'female', bloodGroup: 'O+', city: 'Hyderabad', mobile: '98xxxxxx10', patientSince: null,
    medical: { allergies: ['Penicillin'], conditions: ['Asthma'], medications: [] }, consults: 1, lastConsultation: null, nextConsultation: null, history: [], prescriptions: [], documents: [], ...extra,
  });
  const page = () => {
    useSelection.getState().select({ patientId: '1', apptId: 'KDC-AP-A' });
    return show(<CallPatientScreen />);
  };

  it('shows the full profile, and no empty report or prescription lists', async () => {
    replies['GET doctor/patients/1'] = ok(record());
    replies['GET doctor/patients/1/reports'] = ok([]);
    const s = await page();
    for (const t of ['Asha Rao', 'Penicillin', 'Asthma', 'Hyderabad', 'This consultation', 'Current medicines', 'None recorded']) expect(s.text()).toContain(t);
    expect(s.text()).not.toContain('Lab reports');
    expect(s.text()).not.toContain('Previous prescriptions');
  });

  it('lists the lab reports and previous prescriptions', async () => {
    replies['GET doctor/patients/1'] = ok(record({ prescriptions: [{ code: 'KDC-RX-OLD', status: 'issued', issuedAt: '2026-11-01T05:00:00.000Z', diagnosis: ['Migraine'] }] }));
    replies['GET doctor/patients/1/reports'] = ok([{ code: 'R-1', name: 'Complete blood count', category: 'blood', status: 'ready', lab: 'City Lab', memberId: 1, collectedAt: null, reportedAt: '2026-11-02T05:00:00.000Z', flagged: 0, params: 20 }]);
    const s = await page();
    for (const t of ['Lab reports', 'Complete blood count', 'Previous prescriptions', 'Migraine', 'KDC-RX-OLD']) expect(s.text()).toContain(t);
  });
});
