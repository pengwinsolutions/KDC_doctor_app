import type { SupportService } from '../support';
import type { PickedFile } from '../../types';
import { api, request, upload } from './http';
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

/** A help topic and how many answers it holds (GET /public/faq-topics?app=doctor). */
export interface HelpTopic {
  title: string;
  articles: number;
}
/** One answered question for doctors (GET /public/faqs?app=doctor), managed by operations in the admin panel. */
export interface HelpAnswer {
  id: string;
  q: string;
  a: string;
  topic: string;
}

/** The doctors' help centre from the server: topics and their answers. No sign-in needed. */
export async function loadHelp(): Promise<{ topics: HelpTopic[]; faqs: HelpAnswer[] }> {
  const [topics, faqs] = await Promise.all([
    request<HelpTopic[] | null>('GET', 'public/faq-topics?app=doctor', undefined, { auth: false }),
    request<{ id: string; question: string; answer: string; topic: string }[] | null>('GET', 'public/faqs?app=doctor', undefined, { auth: false }),
  ]);
  return {
    topics: (topics ?? []).map((t) => ({ title: t.title, articles: Number(t.articles) || 0 })),
    faqs: (faqs ?? []).map((f) => ({ id: f.id, q: f.question, a: f.answer, topic: f.topic })),
  };
}
