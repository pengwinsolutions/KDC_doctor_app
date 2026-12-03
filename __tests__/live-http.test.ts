/**
 * Live mode, no backend (fetch is stubbed): what the doctor sees when KDC+ can't answer.
 * - The host's HTML "503 Service Unavailable" page (backend not started), any 5xx, or a
 *   non-JSON reply becomes "KDC+ is temporarily unavailable", never a JSON parse error.
 * - A request that never reaches the live server gets plain words with no URL or developer
 *   command; only a backend on this computer gets the "start the backend" hint.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
jest.doMock('../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.kdcplus.com/api/v1', timeoutMs: 2000 },
  LIVE: true,
}));

const { api, unreachableMessage, isLocalApi, SERVER_DOWN } = require('../src/services/live/http') as typeof import('../src/services/live/http');
const { useSession } = require('../src/store/session') as typeof import('../src/store/session');
const { ServiceError } = require('../src/services/errors') as typeof import('../src/services/errors');

const HTML_503 = '<!DOCTYPE html><html><head><title>503 Service Unavailable</title></head><body><h1>Service Unavailable</h1></body></html>';

/** A fetch reply whose body is `text`, parsed the way fetch does (json() rejects on HTML). */
const replyWith = (status: number, text: string) => ({
  status,
  headers: { get: () => (text.startsWith('<') ? 'text/html' : 'application/json') },
  json: async () => JSON.parse(text),
  text: async () => text,
});

async function failureOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as InstanceType<typeof ServiceError>;
  }
  throw new Error('expected the call to fail');
}

beforeEach(() => {
  useSession.setState({ token: 'ok' });
});

describe('server failures', () => {
  it('turns the host’s HTML 503 page into “temporarily unavailable”', async () => {
    (global as any).fetch = jest.fn(async () => replyWith(503, HTML_503));
    const e = await failureOf(api.get('doctor/profile'));
    expect(e).toBeInstanceOf(ServiceError);
    expect(e.code).toBe('unavailable');
    expect(e.message).toBe(SERVER_DOWN);
    expect(e.message).toMatch(/KDC\+ is temporarily unavailable/);
    expect(e.message).not.toMatch(/JSON|Unexpected token|http|localhost|internet|connection/i);
  });

  it('treats any other 5xx, JSON or not, the same way', async () => {
    (global as any).fetch = jest.fn(async () => replyWith(502, 'Bad Gateway'));
    expect((await failureOf(api.post('doctor/duty', { on: true }))).message).toBe(SERVER_DOWN);
    (global as any).fetch = jest.fn(async () => replyWith(500, JSON.stringify({ code: 500, message: 'Internal server error' })));
    expect((await failureOf(api.get('doctor/profile'))).message).toBe(SERVER_DOWN);
  });

  it('keeps the API’s own maintenance message on a JSON 503', async () => {
    (global as any).fetch = jest.fn(async () => replyWith(503, JSON.stringify({ code: 503, message: 'Scheduled maintenance until 6 AM.' })));
    expect((await failureOf(api.get('doctor/profile'))).message).toBe('Scheduled maintenance until 6 AM.');
  });

  it('does not take a 200 HTML page (proxy, captive portal) as a success', async () => {
    (global as any).fetch = jest.fn(async () => replyWith(200, HTML_503));
    const e = await failureOf(api.get('doctor/appointments'));
    expect(e.code).toBe('unavailable');
    expect(e.message).toBe(SERVER_DOWN);
  });

  it('still returns the envelope’s data on success', async () => {
    (global as any).fetch = jest.fn(async () => replyWith(200, JSON.stringify({ code: 200, data: { ok: true } })));
    await expect(api.get('doctor/profile')).resolves.toEqual({ ok: true });
  });
});

describe('server unreachable', () => {
  it('against the live API: plain words, no URL or developer command', async () => {
    (global as any).fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    const e = await failureOf(api.get('doctor/profile'));
    expect(e.code).toBe('unavailable');
    expect(e.message).toBe('Can’t connect. Check your internet connection and try again.');
    expect(e.message).not.toMatch(/https?:|api\.kdcplus|localhost|start:dev|api:reverse|backend/i);
  });

  it('only a backend on this computer gets the developer hint', () => {
    for (const url of ['http://localhost:4000/api/v1', 'http://127.0.0.1:4000/api/v1', 'http://10.0.2.2:4000/api/v1']) {
      expect(isLocalApi(url)).toBe(true);
      expect(unreachableMessage(url)).toMatch(/npm run start:dev/);
      expect(unreachableMessage(url)).toContain(url);
    }
    for (const url of ['https://api.kdcplus.com/api/v1', 'https://localhost.example.com/api/v1']) {
      expect(isLocalApi(url)).toBe(false);
      expect(unreachableMessage(url)).not.toMatch(/start:dev|api:reverse|https?:/);
    }
  });
});

describe('help centre, live', () => {
  it('loads the doctors’ topics and answers from the server, without sign-in', async () => {
    const { loadHelp } = require('../src/services/live/support') as typeof import('../src/services/live/support');
    const seen: { url: string; auth?: string }[] = [];
    (global as any).fetch = jest.fn(async (url: string, init: { headers: Record<string, string> }) => {
      seen.push({ url, auth: init.headers.Authorization });
      return url.includes('faq-topics')
        ? replyWith(200, JSON.stringify({ code: 1, data: [{ title: 'Verification', articles: 2 }] }))
        : replyWith(200, JSON.stringify({ code: 1, data: [{ id: 'KDC-FQ-1', question: 'How long does verification take?', answer: 'Usually 48 hours.', topic: 'Verification' }] }));
    });
    await expect(loadHelp()).resolves.toEqual({
      topics: [{ title: 'Verification', articles: 2 }],
      faqs: [{ id: 'KDC-FQ-1', q: 'How long does verification take?', a: 'Usually 48 hours.', topic: 'Verification' }],
    });
    expect(seen.map((s) => s.url).sort()).toEqual(['https://api.kdcplus.com/api/v1/public/faq-topics?app=doctor', 'https://api.kdcplus.com/api/v1/public/faqs?app=doctor']);
    expect(seen.every((s) => !s.auth)).toBe(true);
  });

  it('a help outage is an error, not demo topics', async () => {
    const { loadHelp } = require('../src/services/live/support') as typeof import('../src/services/live/support');
    (global as any).fetch = jest.fn(async () => replyWith(503, HTML_503));
    await expect(loadHelp()).rejects.toThrow(SERVER_DOWN);
  });
});
