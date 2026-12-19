/**
 * Live mode, no backend (fetch is stubbed): keeping the doctor's day current (clinic "today",
 * consultations left open from earlier days, polling and foreground re-sync), the authenticated
 * file viewer, and resubmitting a verification application.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { AppState, Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.doMock('../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.test/api/v1', timeoutMs: 2000 },
  LIVE: true,
}));

const date = require('../src/utils/date') as typeof import('../src/utils/date');
const { appointmentsForTab, isOpenFromEarlier } = require('../src/store/selectors') as typeof import('../src/store/selectors');
const { useSession } = require('../src/store/session') as typeof import('../src/store/session');
const { saveRefreshToken } = require('../src/store/secure') as typeof import('../src/store/secure');
const { download } = require('../src/services/live/http') as typeof import('../src/services/live/http');
const { openFile, useFileViewer, viewOf } = require('../src/store/fileViewer') as typeof import('../src/store/fileViewer');
const { loadVerification } = require('../src/services/live/sync-account') as typeof import('../src/services/live/sync-account');
const { useVerification } = require('../src/store/verification') as typeof import('../src/store/verification');
const sync = require('../src/services/live/sync') as typeof import('../src/services/live/sync');
const { foregroundSync, FOREGROUND_MIN_GAP_MS } = require('../src/services/live/refresh') as typeof import('../src/services/live/refresh');
const { useLiveRefresh, POLL_MS } = require('../src/hooks/useLiveRefresh') as typeof import('../src/hooks/useLiveRefresh');
const { useLiveSession, waitingRoomView } = require('../src/services/live/session') as typeof import('../src/services/live/session');
import type { Appointment } from '../src/types';

/* ------------------------------------------------------------ fetch stand-in */

type Reply = { status: number; json?: unknown; body?: string; type?: string };
let replies: Record<string, Reply[]> = {};
const calls: { url: string; auth: string | undefined }[] = [];
const reply = (pathPrefix: string, ...r: Reply[]) => (replies[pathPrefix] = [...(replies[pathPrefix] ?? []), ...r]);

beforeEach(() => {
  replies = {};
  calls.length = 0;
  (global as any).fetch = jest.fn(async (url: string, init: { headers?: Record<string, string> }) => {
    calls.push({ url, auth: init.headers?.Authorization });
    const path = url.replace('https://api.test/api/v1/', '');
    const key = Object.keys(replies).find((k) => path.startsWith(k));
    const r = key ? (replies[key].length > 1 ? replies[key].shift()! : replies[key][0]) : { status: 404, json: { code: 404, message: 'Not found' } };
    return {
      status: r.status,
      headers: { get: (h: string) => (h.toLowerCase() === 'content-type' ? (r.type ?? 'application/json') : null) },
      json: async () => r.json ?? null,
      blob: async () => ({ size: r.body?.length ?? 0, data: r.body ?? '' }),
    };
  });
  // The platform's FileReader needs a native module: a stand-in that reads the stub's body.
  (global as any).FileReader = class {
    result: string | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL(blob: { data: string }) {
      this.result = `data:application/octet-stream;base64,${Buffer.from(blob.data).toString('base64')}`;
      this.onload?.();
    }
  };
});

/* ------------------------------------------------------------------- today */

describe('today, live', () => {
  it('follows the clinic’s date from the server, and moves on when the phone’s day changes', () => {
    date.setTodayKey('2026-11-26');
    expect(date.TODAY_KEY).toBe('2026-11-26');
    date.setTodayKey('not a date');
    expect(date.TODAY_KEY).toBe('2026-11-26');
    // Same phone day: the clinic's date stays.
    date.refreshTodayKey(new Date());
    expect(date.TODAY_KEY).toBe('2026-11-26');
    // The phone is on a later day (left open overnight): today moves on.
    const tomorrow = new Date(Date.now() + 86_400_000);
    date.refreshTodayKey(tomorrow);
    expect(date.TODAY_KEY).toBe(date.localTodayKey(tomorrow));
  });

  it('keeps consultations from earlier days that were never closed on today’s list', () => {
    date.setTodayKey('2026-11-26');
    const a = (id: string, dateKey: string, status: Appointment['status']): Appointment =>
      ({ id, patientId: '1', mode: 'video', time: '10:00 AM', endTime: '10:15 AM', date: dateKey, dateKey, status, reason: '', fee: 0, isFollowUp: false });
    const list = [a('today', '2026-11-26', 'upcoming'), a('stuck', '2026-11-25', 'in-progress'), a('missed', '2026-11-24', 'upcoming'), a('done', '2026-11-25', 'completed')];
    expect(appointmentsForTab(list, 'today').map((x) => x.id)).toEqual(['missed', 'stuck', 'today']);
    expect(isOpenFromEarlier(list[1])).toBe(true);
    expect(isOpenFromEarlier(list[3])).toBe(false);
  });
});

/* ------------------------------------------------------------------ files */

describe('the file viewer', () => {
  beforeEach(async () => {
    useSession.setState({ token: 'expired' });
    await saveRefreshToken('refresh-1');
  });

  it('downloads with the doctor’s token, refreshing it once when it has expired', async () => {
    reply('doctor/reports/KDC-LR-1/files/7', { status: 401, json: { code: 401, message: 'Expired' } }, { status: 200, body: '%PDF-1.4', type: 'application/pdf' });
    reply('auth/refresh', { status: 200, json: { code: 200, data: { accessToken: 'fresh', refreshToken: 'refresh-2' } } });
    const file = await download('doctor/reports/KDC-LR-1/files/7');
    expect(file.mime).toBe('application/pdf');
    expect(file.dataUri).toBe(`data:application/pdf;base64,${Buffer.from('%PDF-1.4').toString('base64')}`);
    expect(calls.map((c) => c.auth)).toEqual(['Bearer expired', undefined, 'Bearer fresh']);
  });

  it('shows the server’s reason when the file can’t be read (e.g. the record is no longer shared)', async () => {
    useSession.setState({ token: 'ok' });
    reply('doctor/patients/4/documents/9/content', { status: 404, json: { code: 404, message: 'Document not found' } });
    await act(async () => openFile('doctor/patients/4/documents/9/content', 'Discharge summary'));
    expect(useFileViewer.getState()).toMatchObject({ status: 'error', error: 'Document not found', request: { title: 'Discharge summary' } });
    reply('doctor/patients/4/documents/9/content', { status: 200, body: 'jpeg', type: 'image/jpeg' });
    replies['doctor/patients/4/documents/9/content'].shift();
    await act(async () => useFileViewer.getState().retry());
    expect(useFileViewer.getState().status).toBe('ready');
    expect(useFileViewer.getState().file?.mime).toBe('image/jpeg');
    useFileViewer.getState().close();
    expect(useFileViewer.getState()).toMatchObject({ request: null, file: null });
  });

  it('shows images in the app; hands other files to iOS; says so on Android', () => {
    expect(viewOf('image/png', 'android')).toBe('image');
    expect(viewOf('application/pdf', 'ios')).toBe('share');
    expect(viewOf('application/pdf', 'android')).toBe('unsupported');
  });
});

/* ------------------------------------------------------------ verification */

describe('verification, live', () => {
  const application = (status: string, extra: Record<string, unknown> = {}) => ({
    status,
    canEdit: ['draft', 'docs_requested', 'rejected'].includes(status),
    missing: [],
    submittedAt: '2026-11-20T10:00:00Z',
    slaDueAt: null,
    documents: [{ type: 'registration', label: 'Registration certificate', required: true, state: 'review', note: null, file: { name: 'reg.pdf', sizeBytes: 2048 } }],
    declared: { name: 'Dr. Rao', regNo: 'TSMC/1', council: null, specialty: null, qualification: 'MBBS', experienceYears: 4 },
    requestMessage: null,
    decision: null,
    ...extra,
  });
  beforeEach(() => useSession.setState({ token: 'ok' }));

  it('a documents request carries the reviewer’s message and can be resubmitted', async () => {
    reply('doctor/verification', { status: 200, json: { code: 200, data: application('docs_requested', { requestMessage: 'Upload a clearer registration certificate' }) } });
    await loadVerification();
    expect(useVerification.getState()).toMatchObject({ serverStatus: 'docs_requested', canSubmit: true, rejectionReason: 'Upload a clearer registration certificate' });
  });

  it('a rejected application can be corrected and sent again', async () => {
    reply('doctor/verification', { status: 200, json: { code: 200, data: application('rejected', { decision: { outcome: 'rejected', reason: 'Registration number not found', at: null } }) } });
    await loadVerification();
    expect(useVerification.getState()).toMatchObject({ status: 'rejected', canSubmit: true, rejectionReason: 'Registration number not found' });
  });

  it('the server’s wait is shown on a rate limit (resend too soon, too many wrong passwords)', async () => {
    const { request } = require('../src/services/live/http') as typeof import('../src/services/live/http');
    reply('auth/doctor/login', { status: 429, json: { code: 429, message: 'Please wait 23 seconds before requesting another code.', errors: null } });
    await expect(request('POST', 'auth/doctor/login', { mobile: '9849011204', password: 'x' }, { auth: false })).rejects.toMatchObject({ code: 'rate_limited', message: 'Please wait 23 seconds before requesting another code.' });
  });

  it('each of the server’s missing items ticks off the right checklist row', () => {
    const { missingItemRow } = require('../src/components/doctor/RegistrationChecklist') as typeof import('../src/components/doctor/RegistrationChecklist');
    // The strings VerificationService.missingForSubmit returns.
    expect(missingItemRow('Complete your registration details')).toBe('details');
    expect(missingItemRow('Upload your medical registration')).toBe('documents');
    expect(missingItemRow('Upload your qualification certificate')).toBe('documents');
    expect(missingItemRow('Upload a new profile photograph: Blurred')).toBe('documents');
    expect(missingItemRow('Add at least one qualification')).toBe('qualifications');
    expect(missingItemRow('Correct or remove MD: Wrong year')).toBe('qualifications');
    expect(missingItemRow('Choose at least one consultation type and set its fee')).toBe('fees');
  });

  it('a declaration error lands under the field it is about', () => {
    const { declaredErrorField } = require('../src/screens/auth') as typeof import('../src/screens/auth');
    const { ServiceError } = require('../src/services') as typeof import('../src/services');
    expect(declaredErrorField(new ServiceError('invalid', 'Select your medical council', 'councilId'))).toBe('council');
    expect(declaredErrorField(new ServiceError('invalid', 'Select your specialization', 'primarySpecialtyId'))).toBe('specialization');
    expect(declaredErrorField(new ServiceError('conflict', 'This registration number is already registered with KDC+. Please contact support if this is your number.'))).toBe('regNo');
    expect(declaredErrorField(new ServiceError('invalid', 'name must be longer', 'name'))).toBe('name');
  });

  it('carries the reviewer’s note on a rejected document, and offers the optional "other" document', async () => {
    reply('doctor/verification', {
      status: 200,
      json: {
        code: 200,
        data: application('docs_requested', {
          documents: [
            { type: 'registration', label: 'Medical registration', required: true, state: 'rejected', note: 'The number is unreadable', file: { name: 'reg.pdf', sizeBytes: 2048 } },
            { type: 'other', label: 'Other document (if asked)', required: false, state: 'missing', note: null, file: null },
          ],
        }),
      },
    });
    await loadVerification();
    const [reg, other] = useVerification.getState().documents;
    expect(reg).toMatchObject({ id: 'registration', state: 'rejected', required: true, note: 'The number is unreadable' });
    expect(other).toMatchObject({ id: 'other', state: 'missing', required: false });
    expect(other.note).toBeUndefined();
  });

  it('keeps a qualification’s review state and note', () => {
    const { toQualification } = require('../src/services/live/sync-account') as typeof import('../src/services/live/sync-account');
    expect(toQualification({ id: 1, degree: 'MD', institution: 'AIIMS', yearFrom: 2010, yearTo: 2013, state: 'rejected', note: 'Wrong year' })).toMatchObject({ degree: 'MD', state: 'rejected', note: 'Wrong year' });
    expect(toQualification({ id: 2, degree: 'MBBS', institution: 'OMC', yearFrom: 2004, yearTo: 2009, state: 'verified', note: null }).note).toBeUndefined();
  });

  it('nothing to send while the application is with the reviewers', async () => {
    reply('doctor/verification', { status: 200, json: { code: 200, data: application('in_review') } });
    await loadVerification();
    expect(useVerification.getState().canSubmit).toBe(false);
  });
});

/* ------------------------------------------------------ the report inbox */

describe('the lab-report inbox, live', () => {
  const report = (code: string, memberId: number, reviewedByYou = false) => ({
    code, name: 'Lipid profile', category: 'blood', status: 'ready', lab: 'KDC Labs', memberId, collectedAt: null, reportedAt: '2026-11-20T10:00:00Z', flagged: 1, params: 8, reviewedByYou, patient: { memberId, name: 'Asha' },
  });
  beforeEach(() => useSession.setState({ token: 'ok' }));

  it('pages GET doctor/reports and merges every shared patient’s reports, keeping review notes', async () => {
    const { loadReportInbox } = require('../src/services/live/sync-records') as typeof import('../src/services/live/sync-records');
    const { useRecords, countAwaiting } = require('../src/store/records') as typeof import('../src/store/records');
    useRecords.setState({ reports: [{ id: 'R-1', name: 'Old', category: 'Blood Tests', date: '', lab: '', status: 'reviewed', flagged: 0, params: 0, patientId: '7', note: 'Looks fine' }, { id: 'X-9', name: 'Other', category: 'Imaging', date: '', lab: '', status: 'ready', flagged: 0, params: 0, patientId: '8' }] });
    const first = Array.from({ length: 50 }, (_, i) => report(`R-${i + 1}`, 7, i === 0));
    reply('doctor/reports', { status: 200, json: { code: 200, data: { rows: first, total: 51 } } }, { status: 200, json: { code: 200, data: { rows: [report('R-51', 12)], total: 51 } } });
    await loadReportInbox();
    const urls = calls.map((c) => c.url).filter((u) => u.includes('doctor/reports'));
    expect(urls).toEqual(['https://api.test/api/v1/doctor/reports?status=ready&page=1&limit=50', 'https://api.test/api/v1/doctor/reports?status=ready&page=2&limit=50']);
    const reports = useRecords.getState().reports;
    expect(reports).toHaveLength(52);
    expect(reports.find((r) => r.id === 'R-1')).toMatchObject({ status: 'reviewed', note: 'Looks fine', patientId: '7' });
    expect(reports.find((r) => r.id === 'R-51')).toMatchObject({ status: 'ready', patientId: '12' });
    expect(countAwaiting(reports)).toBe(51);
  });
});

/* ------------------------------------------------------- staying current */

describe('staying current', () => {
  it('re-syncs on returning to the foreground, but not twice in quick succession', async () => {
    const spy = jest.spyOn(sync, 'syncAll').mockResolvedValue(undefined);
    const t0 = Date.now() + 10 * FOREGROUND_MIN_GAP_MS;
    expect(await foregroundSync(t0)).toBe(true);
    expect(await foregroundSync(t0 + 1000)).toBe(false);
    expect(await foregroundSync(t0 + FOREGROUND_MIN_GAP_MS + 1)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('polls while the screen is open and the app is in the foreground, and stops otherwise', async () => {
    jest.useFakeTimers();
    const load = jest.fn(async () => undefined);
    let pull: (() => Promise<void>) | null = null;
    function Probe() {
      const r = useLiveRefresh(load);
      pull = r.onRefresh;
      return <Text>{r.refreshControl ? 'pull' : 'none'}</Text>;
    }
    const listen = AppState.addEventListener as jest.Mock;
    listen.mockClear();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<Probe />);
    });
    expect(load).not.toHaveBeenCalled(); // already loaded: no extra request on mount
    await act(async () => jest.advanceTimersByTime(POLL_MS));
    expect(load).toHaveBeenCalledTimes(1);

    // Backgrounded: no polling.
    const onChange = listen.mock.calls.at(-1)![1] as (s: string) => void;
    await act(async () => onChange('background'));
    await act(async () => jest.advanceTimersByTime(POLL_MS * 3));
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => onChange('active'));
    await act(async () => jest.advanceTimersByTime(POLL_MS));
    expect(load).toHaveBeenCalledTimes(2);

    // Pull-to-refresh.
    await act(async () => pull!());
    expect(load).toHaveBeenCalledTimes(3);

    await act(async () => tree.unmount());
    await act(async () => jest.advanceTimersByTime(POLL_MS * 3));
    expect(load).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });
});

/* ------------------------------------------------------------ waiting room */

describe('the waiting room, live', () => {
  const session = (over: Record<string, unknown> = {}) => ({ code: 'KDC-CN-1', appointmentCode: 'KDC-AP-1', mode: 'video', state: 'waiting', appointmentStatus: 'confirmed', scheduledAt: '2026-11-27T05:00:00.000Z', patientInRoom: false, doctorJoined: false, startedAt: null, endedAt: null, elapsedSeconds: null, patientJoinedAt: null, patientLeftAt: null, cancellation: null, ...over });

  it('polls the session every 5 s while open and in front, catches up on return, and stops once it is over', async () => {
    jest.useFakeTimers();
    useSession.setState({ token: 'access' });
    const joinedAt = '2026-11-27T05:22:36.000Z';
    reply('doctor/consultations/KDC-AP-1', { status: 200, json: { code: 1, data: session() } }, { status: 200, json: { code: 1, data: session({ patientInRoom: true, patientJoinedAt: joinedAt, appointmentStatus: 'waiting' }) } }, { status: 200, json: { code: 1, data: session({ state: 'ended', appointmentStatus: 'cancelled', endedBy: 'system', endReason: 'The doctor did not join', patientJoinedAt: joinedAt, cancellation: { by: 'system', reason: 'The doctor did not join', at: joinedAt, lateFee: null, refundAmount: '349.00' } }) } });
    const seen: string[] = [];
    function Probe() {
      const s = useLiveSession('KDC-AP-1');
      const v = waitingRoomView(s, 'Swathi Yadav');
      seen.push(v.closed?.title ?? v.patientLine);
      return <Text>{v.patientLine}</Text>;
    }
    const sessionCalls = () => calls.filter((c) => c.url.includes('doctor/consultations/KDC-AP-1')).length;
    const listen = AppState.addEventListener as jest.Mock;
    listen.mockClear();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<Probe />);
    });
    expect(sessionCalls()).toBe(1);
    expect(seen.at(-1)).toBe('Hasn’t joined yet');
    await act(async () => jest.advanceTimersByTime(5000));
    expect(seen.at(-1)).toBe(`In the waiting room since ${date.clockOf(joinedAt)}`);

    // Backgrounded: no polling; back in front: at once.
    const onChange = listen.mock.calls.at(-1)![1] as (s: string) => void;
    await act(async () => onChange('background'));
    await act(async () => jest.advanceTimersByTime(30_000));
    expect(sessionCalls()).toBe(2);
    await act(async () => onChange('active'));
    expect(sessionCalls()).toBe(3);
    // Cancelled by the doctor-late rule: said so (with the refund), and no more polling.
    expect(seen.at(-1)).toBe('Cancelled: you didn’t join in time');
    const v = waitingRoomView(session({ state: 'ended', appointmentStatus: 'cancelled', cancellation: { by: 'system', reason: 'The doctor did not join', at: joinedAt, lateFee: null, refundAmount: '349.00' }, patientJoinedAt: joinedAt }) as never, 'Swathi Yadav');
    expect(v.closed!.body).toMatch(/Swathi Yadav was refunded ₹349\./);
    await act(async () => jest.advanceTimersByTime(30_000));
    expect(sessionCalls()).toBe(3);
    await act(async () => tree.unmount());
    jest.useRealTimers();
  });

  it('shows a patient who joined and left, a no-show and an ended call', () => {
    const at = '2026-11-27T05:02:00.000Z';
    const left = '2026-11-27T05:05:00.000Z';
    expect(waitingRoomView(session({ patientJoinedAt: at, patientLeftAt: left }) as never, 'Ravi').patientLine).toBe(`Joined at ${date.clockOf(at)}, left at ${date.clockOf(left)}`);
    expect(waitingRoomView(session({ state: 'ended', appointmentStatus: 'no_show' }) as never, 'Ravi').closed).toMatchObject({ title: 'Marked as a no-show' });
    expect(waitingRoomView(session({ state: 'ended', appointmentStatus: 'in_progress' }) as never, 'Ravi').closed).toMatchObject({ title: 'The call has ended' });
    expect(waitingRoomView(null, 'Ravi')).toEqual({ patientLine: 'Checking…', present: false, closed: null });
  });
});


/* ------------------------------------------------------------- duty, live */

describe('going on duty before verification, live', () => {
  const flows = require('../src/store/flows') as typeof import('../src/store/flows');
  const { useAppointments } = require('../src/store/appointments') as typeof import('../src/store/appointments');
  const { useToastStore } = require('../src/store/toast') as typeof import('../src/store/toast');

  it('explains instead of asking the server (which would refuse with an error)', () => {
    useVerification.setState({ status: 'pending' });
    useAppointments.setState({ onDuty: false });
    flows.setOnDuty(true);
    expect(calls.some((c) => c.url.includes('doctor/duty'))).toBe(false);
    expect(useAppointments.getState().onDuty).toBe(false);
    expect(useToastStore.getState().current).toMatchObject({ tone: 'info', title: 'You can go on duty once you’re verified' });
  });

  it('lets a verified doctor go on duty', async () => {
    reply('doctor/duty', { status: 200, json: { code: 200, data: { onDuty: true } } });
    useVerification.setState({ status: 'approved' });
    flows.setOnDuty(true);
    await act(async () => undefined);
    expect(calls.some((c) => c.url.includes('doctor/duty'))).toBe(true);
    expect(useAppointments.getState().onDuty).toBe(true);
  });
});

/* ------------------------------------------------- waiting room opening, live */

describe('when the waiting room opens, live', () => {
  const { roomOpensAt } = require('../src/screens/consultation') as typeof import('../src/screens/consultation');
  const { loadRoomOpensMinutes } = require('../src/services/live/session') as typeof import('../src/services/live/session');

  it('uses the server’s start time and Settings → waitingRoomOpensMinutes', async () => {
    expect(roomOpensAt('2026-11-26T05:00:00.000Z', '2026-11-26', '10:30 AM', 15)?.toISOString()).toBe('2026-11-26T04:45:00.000Z');
    reply('config/public', { status: 200, json: { code: 200, data: { rules: { waitingRoomOpensMinutes: 15 } } } });
    expect(await loadRoomOpensMinutes()).toBe(15);
  });
});

/* ------------------------------------------------------ running late, live */

describe('running late, live', () => {
  const flows = require('../src/store/flows') as typeof import('../src/store/flows');

  it('reports how many patients the server actually told', async () => {
    useSession.setState({ token: 'ok' });
    reply('doctor/running-late', { status: 200, json: { code: 200, data: { minutes: 15, appointments: [{ code: 'A' }, { code: 'B' }] } } });
    reply('doctor/appointments', { status: 200, json: { code: 200, data: { rows: [], total: 0 } } });
    expect(await flows.notifyRunningLate()).toBe(2);
  });
});

/* ------------------------------------------ resending a prescription, live */

describe('resending a prescription whose first reply was lost, live', () => {
  const { livePrescriptionsService } = require('../src/services/live/prescriptions') as typeof import('../src/services/live/prescriptions');
  const rx = (status: 'draft' | 'failed') =>
    ({ key: 'KDC-AP-1', id: 'draft-KDC-AP-1', patientId: '1', apptId: 'KDC-AP-1', date: '', diagnosis: ['Fever'], medicines: [], advice: [], investigations: [], followUp: { required: false, date: '', mode: 'video', note: '' }, status }) as any;

  beforeEach(() => {
    useSession.setState({ token: 'ok' });
    reply('doctor/consultations/KDC-AP-1/prescription', { status: 409, json: { code: 409, message: 'This prescription has been issued and can’t be changed.' } });
  });

  it('treats an already-issued prescription as sent on a retry', async () => {
    replies['doctor/consultations/KDC-AP-1/prescription'] = [
      { status: 409, json: { code: 409, message: 'This prescription has been issued and can’t be changed.' } },
      { status: 200, json: { code: 200, data: { code: 'KDC-RX-9', status: 'issued', issuedAt: '2026-11-26T05:20:00.000Z' } } },
    ];
    await expect(livePrescriptionsService.send(rx('failed'))).resolves.toEqual({ sentAt: '2026-11-26T05:20:00.000Z', code: 'KDC-RX-9' });
  });

  it('still shows the conflict on a first send', async () => {
    await expect(livePrescriptionsService.send(rx('draft'))).rejects.toThrow('has been issued');
  });
});

/* ------------------------------------------------ withdrawing a prescription */

describe('withdrawing an issued prescription, live', () => {
  const flows = require('../src/store/flows') as typeof import('../src/store/flows');
  const { usePrescriptions } = require('../src/store/prescriptions') as typeof import('../src/store/prescriptions');
  const issued = { key: 'KDC-AP-1', id: 'KDC-RX-9', patientId: '1', apptId: 'KDC-AP-1', date: '', diagnosis: ['Fever'], medicines: [], advice: [], investigations: [], followUp: { required: false, date: '', mode: 'video', note: '' }, status: 'sent' } as any;

  beforeEach(() => {
    useSession.setState({ token: 'ok' });
    usePrescriptions.setState({
      docs: { 'KDC-RX-9': issued },
      drafts: { 'KDC-AP-1': issued },
      summaries: [{ id: 'KDC-RX-9', patientId: '1', date: '', title: 'Fever', items: 1, status: 'active' }],
    });
  });

  it('posts the reason, marks it withdrawn and frees the consultation for a corrected one', async () => {
    reply('doctor/prescriptions/KDC-RX-9/cancel', { status: 200, json: { code: 200, data: {} } });
    reply('doctor/prescriptions?', { status: 200, json: { code: 200, data: { rows: [], total: 0 } } });
    await expect(flows.withdrawPrescription('KDC-RX-9', '  Wrong dose  ')).resolves.toBe(true);
    const call = (global as any).fetch.mock.calls.find((c: [string]) => c[0].endsWith('doctor/prescriptions/KDC-RX-9/cancel'));
    expect(JSON.parse(call[1].body)).toEqual({ reason: 'Wrong dose' });
    const s = usePrescriptions.getState();
    expect(s.docs['KDC-RX-9'].cancelled?.reason).toBe('Wrong dose');
    expect(s.summaries[0].status).toBe('cancelled');
    expect(s.drafts['KDC-AP-1']).toBeUndefined();
  });

  it('keeps it issued and says why when the server refuses', async () => {
    reply('doctor/prescriptions/KDC-RX-9/cancel', { status: 409, json: { code: 409, message: 'This prescription is already cancelled.' } });
    await expect(flows.withdrawPrescription('KDC-RX-9', 'Wrong dose')).resolves.toBe(false);
    expect(usePrescriptions.getState().docs['KDC-RX-9'].cancelled).toBeUndefined();
  });
});

/* ------------------------------------------------------------ clinic clock */

describe('the clinic’s clock (IST), live', () => {
  it('reads times on the clinic’s clock whatever the phone’s zone', () => {
    // 04:00 UTC is 9:30 AM in the clinic.
    const at = new Date(Date.UTC(2026, 10, 26, 4, 0));
    expect(date.clinicMinutesOfDay(at)).toBe(9 * 60 + 30);
    expect(date.clinicClock12(at)).toBe('9:30 AM');
    expect(date.clinicMoment('2026-11-26', 9 * 60 + 30).toISOString()).toBe('2026-11-26T04:00:00.000Z');
  });
});

describe('sub-specialization options', () => {
  const { subSpecializationsFor } = require('../src/mock-data/options') as typeof import('../src/mock-data/options');
  it('offers the specialty’s own list, keeps a saved value, and only None for an unknown one', () => {
    expect(subSpecializationsFor('Dermatology')).toContain('Trichology');
    expect(subSpecializationsFor('Dermatology')).not.toContain('Electrophysiology');
    expect(subSpecializationsFor('Dermatology', 'Laser Surgery')).toEqual(expect.arrayContaining(['Laser Surgery', 'None']));
    expect(subSpecializationsFor('Radiology')).toEqual(['None']);
  });
});

describe('prescription autosave, live', () => {
  const { saveDraft } = require('../src/services/live/flows-records') as typeof import('../src/services/live/flows-records');
  const { usePrescriptions } = require('../src/store/prescriptions') as typeof import('../src/store/prescriptions');
  const { useToastStore } = require('../src/store/toast') as typeof import('../src/store/toast');

  it('says so when a save fails, retries, and says when it lands', async () => {
    jest.useFakeTimers();
    useSession.setState({ token: 'ok' });
    usePrescriptions.setState({ drafts: {} });
    usePrescriptions.getState().ensureDraft('KDC-AP-1', { patientId: 'p1' });
    reply('doctor/consultations/KDC-AP-1/prescription', { status: 503, json: { code: 503, message: 'Down' } }, { status: 200, json: { code: 200, message: 'OK', data: null } });
    await saveDraft('KDC-AP-1', 'KDC-AP-1');
    expect(useToastStore.getState().current).toMatchObject({ tone: 'caution', title: 'Prescription draft not saved' });
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(calls.filter((c) => c.url.endsWith('KDC-AP-1/prescription'))).toHaveLength(2);
    expect(useToastStore.getState().current).toMatchObject({ tone: 'success', title: 'Prescription draft saved' });
    jest.useRealTimers();
  });
});
