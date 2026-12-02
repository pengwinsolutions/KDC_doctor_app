/* eslint-disable @typescript-eslint/no-require-imports -- lazy require: the live http client imports stores */
/**
 * The one file viewer (FileViewerHost in App.tsx): any screen calls `openFile` with the backend
 * path of a file served behind the doctor's sign-in, and the viewer downloads and shows it.
 * The file stays in memory while it's shown; closing forgets it.
 */
import { create } from 'zustand';
import type { DownloadedFile } from '../services/live/http';

export interface FileViewerState {
  request: { path: string; title: string } | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  file: DownloadedFile | null;
  error: string | null;
  open: (path: string, title: string) => Promise<void>;
  retry: () => Promise<void>;
  close: () => void;
}

/** How a downloaded file can be shown: in the app (images), handed to the phone (iOS), or not at all. */
export function viewOf(mime: string, os: string): 'image' | 'share' | 'unsupported' {
  if (mime.startsWith('image/')) return 'image';
  return os === 'ios' ? 'share' : 'unsupported';
}

let seq = 0;

export const useFileViewer = create<FileViewerState>()((set, get) => ({
  request: null,
  status: 'idle',
  file: null,
  error: null,
  open: async (path, title) => {
    const mine = ++seq;
    set({ request: { path, title }, status: 'loading', file: null, error: null });
    try {
      const { download } = require('../services/live/http') as typeof import('../services/live/http');
      const file = await download(path);
      // Closed or replaced meanwhile: drop this one.
      if (mine === seq) set({ status: 'ready', file });
    } catch (e) {
      if (mine === seq) set({ status: 'error', error: e instanceof Error ? e.message : 'Couldn’t open the file.' });
    }
  },
  retry: async () => {
    const r = get().request;
    if (r) await get().open(r.path, r.title);
  },
  close: () => {
    seq++;
    set({ request: null, status: 'idle', file: null, error: null });
  },
}));

export const openFile = (path: string, title: string) => useFileViewer.getState().open(path, title);
