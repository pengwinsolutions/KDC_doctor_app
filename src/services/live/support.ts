import type { SupportService } from '../support';
import type { PickedFile } from '../../types';
import { api, upload } from './http';
import { loadTicket } from './sync-account';

/** Support tickets (/me/support-tickets). The app's form has no topic picker, so tickets are filed under "Other". */
export const liveSupportService: SupportService = {
  async reply(ticketId, text) {
    await api.post(`me/support-tickets/${encodeURIComponent(ticketId)}/messages`, { text });
    await loadTicket(ticketId);
  },
  async create(subject, description) {
    const t = await api.post<{ id: string }>('me/support-tickets', { subject: subject.trim(), category: 'Other', description: description.trim() });
    await loadTicket(t.id);
    return { id: t.id };
  },
};

/** A file on a ticket: uploaded (purpose ticket_attachment) and sent with a message, so support can open it. */
export async function attachToTicket(ticketId: string, file: PickedFile): Promise<void> {
  const uploaded = await upload('ticket_attachment', file);
  await api.post(`me/support-tickets/${encodeURIComponent(ticketId)}/messages`, { text: `Attached ${file.name}`, attachments: [uploaded.id] });
  await loadTicket(ticketId);
}
