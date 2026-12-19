/* eslint-disable @typescript-eslint/no-require-imports -- lazy requires break import cycles between stores and live services */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { services } from '../services';
import { digits } from '../validation/schemas';
import { persistStorage } from './storage';
import { LIVE } from '../services/config';

interface SessionState {
  token: string | null;
  mobile: string | null;
  otpMobile: string | null;
  /** What the code screen is for: signing in, or setting a new password (recovery, first password). */
  otpMode: 'login' | 'recovery';
  /** Signs in with mobile + password; false when an SMS code is needed first (the code screen). */
  requestOtp: (mobile: string, password: string) => Promise<boolean>;
  requestRecovery: (mobile: string) => Promise<void>;
  /** Registration: creates the doctor account; the SMS code then signs in. */
  requestRegistration: (details: { name: string; gender?: string; mobile: string; email?: string; password: string }) => Promise<void>;
  verifyOtp: (code: string) => Promise<void>;
  resendOtp: () => Promise<void>;
  /** Recovery: the code and a new password. Afterwards the doctor signs in with it. */
  resetPassword: (code: string, newPassword: string) => Promise<void>;
  logout: () => void;
}

/** Asked at registration; saved to the profile once the code signs the doctor in (sign-up itself doesn't take it). */
let pendingGender: string | null = null;

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      token: null,
      mobile: null,
      otpMobile: null,
      otpMode: 'login',
      requestOtp: async (mobile, password) => {
        pendingGender = null;
        const normalized = digits(mobile);
        const session = await services.auth.login(normalized, password);
        if (session) set({ token: session.token, mobile: session.mobile, otpMobile: null });
        else set({ otpMobile: normalized, otpMode: 'login' });
        return !!session;
      },
      requestRegistration: async (details) => {
        const normalized = digits(details.mobile);
        const { gender, ...account } = details;
        await services.auth.register({ ...account, mobile: normalized });
        pendingGender = gender || null;
        set({ otpMobile: normalized, otpMode: 'login' });
      },
      requestRecovery: async (mobile) => {
        const normalized = digits(mobile);
        await services.auth.sendRecoveryOtp(normalized);
        set({ otpMobile: normalized, otpMode: 'recovery' });
      },
      verifyOtp: async (code) => {
        const { token, mobile } = await services.auth.verifyOtp(get().otpMobile ?? '', code);
        set({ token, mobile, otpMobile: null });
        if (pendingGender) {
          const gender = pendingGender.toLowerCase() as 'male' | 'female' | 'other';
          pendingGender = null;
          // Best effort: the declaration asks again (pre-filled) if this didn't reach the server.
          const { useDoctor } = require('./doctor') as typeof import('./doctor');
          await useDoctor.getState().saveProfile({ gender }).catch(() => undefined);
        }
      },
      resendOtp: async () => {
        await services.auth.resendOtp(get().otpMobile ?? '');
      },
      resetPassword: async (code, newPassword) => {
        await services.auth.resetPassword(get().otpMobile ?? '', code, newPassword);
        set({ otpMode: 'login' });
      },
      logout: () => {
        if (LIVE) {
          // Ends the session on the server and forgets every patient detail loaded on this phone.
          const token = get().token;
          // This phone leaves the account first (that needs the session, so before the token is
          // dropped below), then the session ends.
          const push = require('../notifications/push') as typeof import('../notifications/push');
          const http = require('../services/live/http') as typeof import('../services/live/http');
          void http.forgetSession();
          void push.stopPush(token).finally(() => http.endSession(token));
          void Promise.resolve(require('../services/live/sync') as typeof import('../services/live/sync')).then((m) => m.clearAll());
        }
        set({ token: null, mobile: null, otpMobile: null });
      },
    }),
    {
      name: 'session',
      storage: persistStorage,
      // Live: the access token never touches the disk (the refresh token is in the Keychain).
      partialize: (s) => (LIVE ? { mobile: s.mobile } : { token: s.token, mobile: s.mobile }),
    },
  ),
);
