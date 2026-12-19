/**
 * Live: the consultation session on the server (GET /doctor/consultations/:code), polled while a
 * screen shows it: every few seconds while the screen is focused and the app is in the
 * foreground, at once on coming back, and not at all once the appointment is over
 * (completed, cancelled, no-show).
 */
import React from 'react';
import { LIVE } from '../config';
import { useForeground, useScreenFocus } from '../../hooks/useLiveRefresh';
import { clockOf } from '../../utils/date';
import { api, request } from './http';

export interface LiveSession {
  state: 'waiting' | 'live' | 'dropped' | 'ended';
  appointmentStatus?: 'pending_payment' | 'requested' | 'confirmed' | 'waiting' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
  patientInRoom: boolean;
  doctorJoined?: boolean;
  startedAt: string | null;
  endedAt: string | null;
  endedBy?: 'doctor' | 'system' | 'admin' | null;
  /** Why it ended when the doctor didn't end it ("The doctor did not join", a force-end reason). */
  endReason?: string | null;
  patientJoinedAt?: string | null;
  patientLeftAt?: string | null;
  cancellation?: { by: string | null; reason: string | null; at: string | null; lateFee: number | string | null; refundAmount: number | string | null } | null;
  elapsedSeconds: number | null;
  scheduledAt: string;
}

/** The server's default for Settings → healthcare.waitingRoomOpensMinutes. */
export const DEFAULT_ROOM_OPENS_MINUTES = 10;
interface PublicConfig {
  rules?: { waitingRoomOpensMinutes?: number };
  /** The server has Google Maps set up for address auto-fill (GET /geo/*). */
  addressAutofill?: boolean;
}
let publicConfig: Promise<PublicConfig | null> | null = null;

/** GET /config/public?app=doctor, read once per launch (null, and tried again next time, when it fails). */
export function loadPublicConfig(): Promise<PublicConfig | null> {
  publicConfig ??= request<PublicConfig>('GET', 'config/public?app=doctor', undefined, { auth: false }).catch(() => {
    publicConfig = null; // try again next time
    return null;
  });
  return publicConfig;
}

/** How many minutes before the start the waiting room opens (Settings → waitingRoomOpensMinutes, 0–60). */
export function loadRoomOpensMinutes(): Promise<number> {
  return loadPublicConfig().then((c) => {
    const m = c?.rules?.waitingRoomOpensMinutes;
    return typeof m === 'number' && Number.isFinite(m) && m >= 0 ? m : DEFAULT_ROOM_OPENS_MINUTES;
  });
}

export function useRoomOpensMinutes(): number {
  const [minutes, setMinutes] = React.useState(DEFAULT_ROOM_OPENS_MINUTES);
  React.useEffect(() => {
    if (!LIVE) return;
    let alive = true;
    void loadRoomOpensMinutes().then((m) => alive && setMinutes(m));
    return () => {
      alive = false;
    };
  }, []);
  return minutes;
}

const OVER = ['completed', 'cancelled', 'no_show'];
/** The appointment is over: nothing more will change in the waiting room. */
export const sessionOver = (s: LiveSession | null) => Boolean(s && OVER.includes(s.appointmentStatus ?? ''));

export function fetchSession(code: string): Promise<LiveSession> {
  return api.get<LiveSession>(`doctor/consultations/${encodeURIComponent(code)}`);
}

/** The session, refreshed every `everyMs` (0: once). Null in the demo, before it loads, or if it can't be read. */
export function useLiveSession(code: string, everyMs = 5000): LiveSession | null {
  const [session, setSession] = React.useState<LiveSession | null>(null);
  const focused = useScreenFocus();
  const foreground = useForeground();
  React.useEffect(() => setSession(null), [code]);
  React.useEffect(() => {
    if (!LIVE || !code || !focused || !foreground) return;
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
    };
    const load = () =>
      fetchSession(code).then((s) => {
        if (!alive) return;
        setSession(s);
        if (sessionOver(s)) stop(); // nothing more will change
      }, () => undefined);
    void load();
    if (everyMs) timer = setInterval(load, everyMs);
    return () => {
      alive = false;
      stop();
    };
  }, [code, everyMs, focused, foreground]);
  return session;
}

/**
 * What the doctor's waiting room shows for the session: the patient's line, and once the
 * appointment can't be started any more, why (with the patient's refund) — Start is then off.
 */
export function waitingRoomView(s: LiveSession | null, patientName: string): { patientLine: string; present: boolean; closed: { title: string; body: string } | null } {
  if (!s) return { patientLine: 'Checking…', present: false, closed: null };
  const joined = s.patientJoinedAt ? clockOf(s.patientJoinedAt) : null;
  const patientLine = s.patientInRoom
    ? `In the waiting room${joined ? ` since ${joined}` : ''}`
    : joined && s.patientLeftAt
      ? `Joined at ${joined}, left at ${clockOf(s.patientLeftAt)}`
      : joined
        ? `Joined at ${joined}`
        : 'Hasn’t joined yet';
  const refund = Number(s.cancellation?.refundAmount ?? 0);
  const refunded = refund > 0 ? ` ${patientName} was refunded ₹${refund}.` : '';
  const reason = s.cancellation?.reason ?? s.endReason;
  let closed: { title: string; body: string } | null = null;
  if (s.appointmentStatus === 'cancelled') {
    closed =
      reason === 'The doctor did not join'
        ? { title: 'Cancelled: you didn’t join in time', body: `The consultation wasn’t started within the allowed time after the slot while ${patientName} was waiting, so it was cancelled automatically.${refunded}` }
        : { title: 'This appointment was cancelled', body: `${reason ? `${reason.replace(/\.$/, '')}.` : ''}${refunded}`.trim() };
  } else if (s.appointmentStatus === 'no_show') {
    closed = { title: 'Marked as a no-show', body: `${patientName} didn’t join this consultation.` };
  } else if (s.appointmentStatus === 'completed') {
    closed = { title: 'Consultation completed', body: 'It can’t be started again.' };
  } else if (s.state === 'ended') {
    closed = { title: 'The call has ended', body: 'It can’t be rejoined. Finish the notes and prescription from the consultation.' };
  }
  return { patientLine: closed && !s.patientInRoom && !joined ? 'Didn’t join' : patientLine, present: s.patientInRoom, closed };
}
