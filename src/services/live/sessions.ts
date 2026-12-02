/**
 * Live: the account's signed-in devices (GET me/sessions) and signing one out
 * (DELETE me/sessions/:id). The current session can't be signed out here: that's Log out.
 */
import { api } from './http';

export interface ApiSession {
  id: number;
  platform: string | null;
  appVersion: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  current: boolean;
}

export interface SignedInDevice {
  id: number;
  name: string;
  detail: string;
  current: boolean;
}

const PLATFORM: Record<string, string> = { android: 'Android phone', ios: 'iPhone', web: 'Web browser' };

/** "Android phone · app 1.2.0", or what the user agent says, or "Unknown device". */
function nameOf(s: ApiSession): string {
  const base = (s.platform && PLATFORM[s.platform.toLowerCase()]) || (s.userAgent ? (/okhttp|android/i.test(s.userAgent) ? 'Android phone' : /iphone|ios|darwin|cfnetwork/i.test(s.userAgent) ? 'iPhone' : /mozilla/i.test(s.userAgent) ? 'Web browser' : 'Device') : 'Device');
  return s.appVersion ? `${base} · app ${s.appVersion}` : base;
}

/** "Active now", "Today, 4:05 PM", "2 Dec 2026". */
export function lastSeen(iso: string | null, now = new Date()): string {
  if (!iso) return 'Not used yet';
  const d = new Date(iso);
  if (now.getTime() - d.getTime() < 5 * 60_000) return 'Active now';
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  if (d.toDateString() === now.toDateString()) return `Today, ${time}`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function toDevice(s: ApiSession, now = new Date()): SignedInDevice {
  return { id: s.id, name: nameOf(s), detail: s.current ? 'This device · Active now' : lastSeen(s.lastUsedAt ?? s.createdAt, now), current: s.current };
}

export async function listDevices(): Promise<SignedInDevice[]> {
  const rows = await api.get<ApiSession[]>('me/sessions');
  const now = new Date();
  // This device first, then the most recently used.
  return rows.map((r) => toDevice(r, now)).sort((a, b) => Number(b.current) - Number(a.current));
}

export async function signOutDevice(id: number): Promise<void> {
  await api.del(`me/sessions/${id}`);
}
