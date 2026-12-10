import type { Prescription } from '../types';
import { simulate } from './mock';

export interface PrescriptionsService {
  send(rx: Prescription): Promise<{ sentAt: string }>;
  /** Withdraws an issued prescription (the pharmacy and the patient are told). */
  cancel(code: string, reason: string): Promise<void>;
}

export const mockPrescriptionsService: PrescriptionsService = {
  async send() {
    await simulate('prescriptions.send', 700);
    return { sentAt: new Date().toISOString() };
  },
  async cancel() {
    await simulate('prescriptions.cancel', 600);
  },
};
