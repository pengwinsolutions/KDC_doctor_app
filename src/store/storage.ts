import { createMMKV } from 'react-native-mmkv';
import { createJSONStorage, type StateStorage } from 'zustand/middleware';

const mmkv = createMMKV({ id: 'kdc-doctor' });

const raw: StateStorage = {
  getItem: (key) => mmkv.getString(key) ?? null,
  setItem: (key, value) => mmkv.set(key, value),
  removeItem: (key) => {
    mmkv.remove(key);
  },
};

export const persistStorage = createJSONStorage(() => raw);

const INSTALL_ID_KEY = 'install-id';

/**
 * This app install's id: how the server tells this phone apart from the doctor's others (push
 * goes to the phones they're signed in on). Random, no personal data, kept until uninstall
 * (sign-out clears the stores, not this).
 */
export function installId(): string {
  let id = mmkv.getString(INSTALL_ID_KEY);
  if (!id) {
    const rand = () => Math.random().toString(36).slice(2, 10);
    id = `d-${Date.now().toString(36)}-${rand()}${rand()}`;
    mmkv.set(INSTALL_ID_KEY, id);
  }
  return id;
}

/** True once per install: the first call before this app install has an id (and gives it one). */
export function firstLaunch(): boolean {
  const first = !mmkv.getString(INSTALL_ID_KEY);
  installId();
  return first;
}
