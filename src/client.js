// -----------------------------------------------------------------------------
// Client of the HTTP server of MaryTTS 5.x (`marytts-server`, port 59125):
//
//   POST <base>/process   form INPUT_TEXT, INPUT_TYPE (TEXT | SSML),
//                         OUTPUT_TYPE=AUDIO, AUDIO=WAVE_FILE, LOCALE, VOICE,
//                         effect_<Name>_selected=on, effect_<Name>_parameters
//                         -> WAV (`audio/x-wav`)
//   GET  <base>/voices    -> one voice per line: `name locale gender type`
//   GET  <base>/version   -> `Mary TTS server 5.2 (impl. unknown)`
//
// Errors are small HTML pages (`<p>The value 'x' of parameter 'VOICE' is not
// valid.`), a 500 carries a Java stack trace: only the first line of the
// first paragraph is kept. The text never reaches a log line or an error.
// -----------------------------------------------------------------------------

import { fitWav } from './wav.js';

// Gladys waits 30 s for the clip: keep a margin for the relay.
export const SPEECH_TIMEOUT_MS = 25_000;
// The periodic check and the voice list.
export const CHECK_TIMEOUT_MS = 10_000;
// Longest server message kept in an error.
const MAX_DETAIL = 160;

export class SpeechError extends Error {
  /**
   * @param {'not_configured'|'unreachable'|'timeout'|'not_found'|'rejected'|'unknown_voice'|'server'|'invalid_response'|'too_long'} kind - What failed.
   * @param {string} message - Technical detail, for the logs.
   * @param {{status?: number, detail?: string, cause?: unknown}} [options]
   */
  constructor(kind, message, { status, detail, cause } = {}) {
    super(message, { cause });
    this.name = 'SpeechError';
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }
}

/**
 * The message of an error page of MaryTTS: the first line of its first
 * paragraph, without tags (a 500 goes on with a stack trace).
 * @param {Buffer} body - The answer.
 * @returns {string} The message, shortened, or ''.
 */
export function errorDetail(body) {
  const html = body.toString('utf8');
  const paragraph = html.match(/<p>([\s\S]*?)(?:<\/p>|<\/h1>|<pre>|$)/i)?.[1] ?? '';
  const flat = paragraph
    .split('\n')[0]
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > MAX_DETAIL ? `${flat.slice(0, MAX_DETAIL - 1)}…` : flat;
}

/**
 * Parse the answer of `/voices`.
 * @param {string} text - One voice per line: `name locale gender type`.
 * @returns {Array<{name: string, locale: string, gender: string}>} The voices, in the server's order.
 * @example
 * parseVoices('upmc-pierre-hsmm fr male hmm\n'); // [{ name: 'upmc-pierre-hsmm', locale: 'fr', gender: 'male' }]
 */
export function parseVoices(text) {
  return text
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[0] !== '')
    .map(([name, locale, gender = '']) => ({ name, locale, gender }));
}

/**
 * Escape a text for an SSML document.
 * @param {string} text - The raw text.
 * @returns {string} The text, safe between tags.
 */
export function escapeXml(text) {
  return text.replace(
    /[<>&"']/g,
    (c) => `&${{ '<': 'lt', '>': 'gt', '&': 'amp', '"': 'quot', "'": 'apos' }[c]};`,
  );
}

/* eslint-disable no-control-regex -- removing control characters is the point */
const NOT_XML =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/* eslint-enable no-control-regex */

/**
 * The text without what XML 1.0 forbids (control characters, lone surrogates,
 * U+FFFE/U+FFFF): MaryTTS parses it as XML, and would fail with a 500 that
 * looks like a server failure.
 * @param {string} text - The raw text.
 * @returns {string} The text, those characters turned into spaces.
 */
export function cleanText(text) {
  return text.replace(NOT_XML, ' ');
}

export class MaryTtsClient {
  /**
   * @param {object} [deps]
   * @param {typeof fetch} [deps.fetch] - Injectable for tests.
   * @param {number} [deps.speechTimeoutMs] - Bound of one synthesis.
   * @param {number} [deps.checkTimeoutMs] - Bound of a check or of the voice list.
   */
  constructor({
    fetch: fetchImpl = globalThis.fetch,
    speechTimeoutMs = SPEECH_TIMEOUT_MS,
    checkTimeoutMs = CHECK_TIMEOUT_MS,
  } = {}) {
    this.fetch = fetchImpl;
    this.speechTimeoutMs = speechTimeoutMs;
    this.checkTimeoutMs = checkTimeoutMs;
  }

  /**
   * One request to the server.
   * @param {string|null} baseUrl - The server.
   * @param {string} path - `/process`, `/voices` or `/version`.
   * @param {{form?: URLSearchParams, timeoutMs: number}} options - The form (POST), the bound.
   * @returns {Promise<{response: Response, body: Buffer}>} A 2xx answer.
   * @throws {SpeechError} On any failure.
   */
  async request(baseUrl, path, { form, timeoutMs }) {
    if (!baseUrl) {
      throw new SpeechError('not_configured', 'no server address configured');
    }
    let response;
    let data;
    try {
      response = await this.fetch(`${baseUrl}${path}`, {
        method: form ? 'POST' : 'GET',
        headers: form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {},
        body: form ? form.toString() : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      // Inside the try: the timeout also covers a body that stalls.
      data = Buffer.from(await response.arrayBuffer());
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new SpeechError('timeout', `${path}: no answer within ${timeoutMs} ms`, {
          cause: err,
        });
      }
      const reason = err?.cause?.code ?? err?.message ?? String(err);
      throw new SpeechError('unreachable', `${path}: request failed (${reason})`, { cause: err });
    }
    if (!response.ok) {
      const { status } = response;
      const detail = errorDetail(data);
      const kind =
        status === 404
          ? 'not_found'
          : status >= 500
            ? 'server'
            : /parameter 'VOICE'/.test(detail)
              ? 'unknown_voice'
              : 'rejected';
      const suffix = detail ? `: ${detail}` : '';
      throw new SpeechError(kind, `${path}: HTTP ${status}${suffix}`, { status, detail });
    }
    return { response, body: data };
  }

  /**
   * Speak a text.
   * @param {string|null} baseUrl - The server.
   * @param {{text: string, voice: {name: string, locale: string}, rate?: string|null, effect?: {name: string, parameters: string}|null, timeoutMs?: number}} speech
   *   What to say, with which voice, at which rate (`+20%`), with which effect.
   * @returns {Promise<{audio: Buffer, type: 'audio/wav', seconds: number, sampleRate: number, resampled: boolean}>} The clip.
   * @throws {SpeechError} On any failure.
   * @example
   * await client.speak('http://192.0.2.10:59125', { text: 'Bonjour.', voice: { name: 'upmc-pierre-hsmm', locale: 'fr' } });
   */
  async speak(
    baseUrl,
    { text: raw, voice, rate = null, effect = null, timeoutMs = this.speechTimeoutMs },
  ) {
    const text = cleanText(raw);
    // A rate needs SSML: the effect `Rate` of MaryTTS leaves the HMM voices
    // unchanged (measured on 5.2), `<prosody rate>` works.
    const ssml = rate
      ? `<?xml version="1.0" encoding="UTF-8"?><speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${escapeXml(voice.locale.replace('_', '-'))}"><prosody rate="${rate}">${escapeXml(text)}</prosody></speak>`
      : null;
    const form = new URLSearchParams({
      INPUT_TEXT: ssml ?? text,
      INPUT_TYPE: ssml ? 'SSML' : 'TEXT',
      OUTPUT_TYPE: 'AUDIO',
      AUDIO: 'WAVE_FILE',
      LOCALE: voice.locale,
      VOICE: voice.name,
    });
    if (effect) {
      form.set(`effect_${effect.name}_selected`, 'on');
      form.set(`effect_${effect.name}_parameters`, effect.parameters);
    }
    const { response, body } = await this.request(baseUrl, '/process', {
      form,
      timeoutMs: Math.min(timeoutMs, this.speechTimeoutMs),
    });
    let clip;
    try {
      clip = fitWav(body);
    } catch (err) {
      throw new SpeechError('too_long', `/process: ${err.message}`, { cause: err });
    }
    if (!clip) {
      const announced = response.headers.get('content-type') ?? 'no content type';
      throw new SpeechError(
        'invalid_response',
        `/process: expected a WAV with sound, got "${announced}" (${body.length} bytes)`,
      );
    }
    return { ...clip, type: 'audio/wav' };
  }

  /**
   * The version of the server, which proves it is MaryTTS.
   * @param {string|null} baseUrl - The server.
   * @returns {Promise<string>} `5.2`, or the whole answer when it has no number.
   * @throws {SpeechError} When it does not answer, or not as MaryTTS.
   */
  async version(baseUrl) {
    const { body } = await this.request(baseUrl, '/version', { timeoutMs: this.checkTimeoutMs });
    const text = body.toString('utf8').trim();
    const match = text.match(/^Mary TTS server\s+(\S+)/i);
    if (!match) {
      throw new SpeechError('invalid_response', '/version: not the answer of MaryTTS');
    }
    return match[1];
  }

  /**
   * The voices installed on the server.
   * @param {string|null} baseUrl - The server.
   * @returns {Promise<Array<{name: string, locale: string, gender: string}>>} The voices.
   * @throws {SpeechError} When it does not answer, or not as MaryTTS.
   */
  async voices(baseUrl, { timeoutMs = this.checkTimeoutMs } = {}) {
    const { body } = await this.request(baseUrl, '/voices', { timeoutMs });
    const voices = parseVoices(body.toString('utf8'));
    if (voices.length === 0) {
      throw new SpeechError('invalid_response', '/voices: no voice installed, or not MaryTTS');
    }
    return voices;
  }
}
