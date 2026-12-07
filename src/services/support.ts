import type { SupportTicket } from '../types';
import { simulate } from './mock';

/** The topics a doctor files a ticket under: the backend's ticket categories that concern doctors (support.service.ts). */
export const TICKET_CATEGORIES = ['Appointments', 'Video Consultation', 'Payments & Payouts', 'Verification', 'Diagnostics', 'Account & Privacy', 'Other'] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export interface SupportService {
  reply(ticketId: string, text: string): Promise<void>;
  create(subject: string, description: string, category?: TicketCategory): Promise<Pick<SupportTicket, 'id'>>;
}

export const mockSupportService: SupportService = {
  async reply() {
    await simulate('support.reply', 300);
  },
  async create() {
    await simulate('support.create', 450);
    return { id: `KDC-ST-${4500 + Math.floor(Math.random() * 400)}` };
  },
};
