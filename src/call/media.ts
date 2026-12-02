import { create } from 'zustand';

/**
 * What the app needs to join the call: one person, one consultation's room. The app joins
 * VideoSDK rooms (meetingId = roomId); any other provider is treated as "calls not set up".
 */
export interface MediaCredentials {
  provider: 'livekit' | 'videosdk' | (string & {});
  url: string;
  roomId: string;
  token: string;
  expiresAt: string;
  /** This person's id in the room (VideoSDK participantId). */
  participantId?: string;
  /** Whether the call sends video; the camera starts on only for 'video'. */
  mode?: 'video' | 'audio';
}

/** The credentials the app can join with (VideoSDK, with a room and token), or null. */
export const joinableMedia = (m: MediaCredentials | null | undefined): MediaCredentials | null =>
  m && m.provider === 'videosdk' && m.roomId && m.token ? m : null;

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
