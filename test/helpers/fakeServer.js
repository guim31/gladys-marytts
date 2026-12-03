// A fetch that answers like the MaryTTS server, from its real answers
// (test/fixtures/marytts, captured from `synesthesiam/marytts:5.2`), and
// records every request. `routes` overrides an endpoint: `(call) => Response`.

import { readFile } from 'node:fs/promises';

const fixture = (path) => readFile(new URL(`../fixtures/marytts/${path}`, import.meta.url));

export const CLIPS = {
  // upmc-pierre-hsmm, 16 kHz.
  ouiFr: await fixture('oui-fr.wav'),
  // cmu-slt-hsmm, 48 kHz.
  yesEn: await fixture('yes-en.wav'),
};
export const ANSWERS = {
  voices: (await fixture('voices.txt')).toString('utf8'),
  version: (await fixture('version.txt')).toString('utf8'),
  badVoice: (await fixture('bad-voice.html')).toString('utf8'),
  noPath: (await fixture('no-path.html')).toString('utf8'),
};

export const text = (body, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=UTF-8' } });

export const html = (body, status) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=UTF-8' } });

export const wav = (body) =>
  new Response(body, { status: 200, headers: { 'content-type': 'audio/x-wav' } });

/**
 * @param {Record<string, (call: object) => Response|Promise<Response>>} [routes] - Answer per path.
 * @returns {typeof fetch & {calls: object[], speech: () => object[]}} The fake.
 */
export function fakeServer(routes = {}) {
  const answers = {
    '/version': () => text(ANSWERS.version),
    '/voices': () => text(ANSWERS.voices),
    '/process': (call) => wav(call.form.LOCALE.startsWith('en') ? CLIPS.yesEn : CLIPS.ouiFr),
    ...routes,
  };
  const calls = [];
  const fetch = async (url, init = {}) => {
    const parsed = new URL(url);
    const form = init.body ? new URLSearchParams(init.body) : null;
    const call = {
      url: parsed,
      path: parsed.pathname,
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      form: form ? Object.fromEntries(form) : null,
      signal: init.signal,
    };
    calls.push(call);
    const answer = answers[call.path];
    return answer ? answer(call) : new Response('', { status: 404 });
  };
  fetch.calls = calls;
  fetch.speech = () => calls.filter((call) => call.path.endsWith('/process'));
  return fetch;
}

/** A logger that records, by level. */
export function recordingLogger() {
  const lines = { info: [], warn: [], debug: [], error: [] };
  const logger = Object.fromEntries(
    Object.keys(lines).map((level) => [level, (message) => lines[level].push(String(message))]),
  );
  return { logger, lines };
}
