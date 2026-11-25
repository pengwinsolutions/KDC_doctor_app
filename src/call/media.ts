import { create } from 'zustand';

/** What the app needs to join the call (LiveKit): one person, one consultation's room. */
export interface MediaCredentials {
  provider: string;
  url: string;
  roomId: string;
  token: string;
  expiresAt: string;
}

interface CallMediaState {
  /** Per appointment: the join credentials, or why there are none (calls not set up on the server). */
  byAppt: Record<string, { media: MediaCredentials | null; notice: string | null }>;
  set: (apptId: string, media: MediaCredentials | null, notice: string | null) => void;
  clear: (apptId: string) => void;
}

/**
 * Kept in memory only: a join token is never written to the phone. After a restart, starting the
 * consultation again (a rejoin) fetches fresh credentials.
 */
export const useCallMedia = create<CallMediaState>()((set) => ({
  byAppt: {},
  set: (apptId, media, notice) => set((s) => ({ byAppt: { ...s.byAppt, [apptId]: { media, notice } } })),
  clear: (apptId) =>
    set((s) => {
      const next = { ...s.byAppt };
      delete next[apptId];
      return { byAppt: next };
    }),
}));
