// -----------------------------------------------------------------------------
// Configuration: defaults (mirrors the manifest), normalization, and the
// language of a request.
//
// One MaryTTS server speaks every language it has voices for: one address,
// and an optional voice per language of the Gladys interface.
// -----------------------------------------------------------------------------

// Languages of the Gladys interface, the ones a voice can be set for.
export const LANGUAGES = ['fr', 'en', 'de', 'es'];

// Language spoken when Gladys gives none (an announcement on an instance
// without administrator): the default of Guilhem's integrations.
export const FALLBACK_LANGUAGE = 'fr';

// Speed of speech, as the SSML `prosody rate` MaryTTS applies (relative to the
// voice's own pace). Keys are stored in the configuration: never rename them.
export const SPEEDS = {
  slower: '-30%',
  slow: '-15%',
  normal: null,
  fast: '+20%',
  faster: '+40%',
};

// Audio effects of MaryTTS (`/audioeffects`), with the parameters it lists
// as defaults. Keys are stored in the configuration: never rename them.
export const EFFECTS = {
  none: null,
  robot: { name: 'Robot', parameters: 'amount:100.0' },
  whisper: { name: 'Whisper', parameters: 'amount:100.0' },
  stadium: { name: 'Stadium', parameters: 'amount:100.0' },
  chorus: {
    name: 'Chorus',
    parameters: 'delay1:466;amp1:0.54;delay2:600;amp2:-0.10;delay3:250;amp3:0.30',
  },
  jetpilot: { name: 'JetPilot', parameters: '' },
};

export const DEFAULT_CONFIG = Object.freeze({
  base_url: '',
  voice_fr: '',
  voice_en: '',
  voice_de: '',
  voice_es: '',
  speed: 'normal',
  effect: 'none',
});

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * The address of the server, as `http(s)://host[:port][/path]` without a
 * trailing slash. A bare `host:port` gets `http://`.
 * @param {unknown} value - What the administrator typed.
 * @returns {string|null} The URL, null when empty or invalid.
 * @example
 * normalizeBaseUrl('192.0.2.10:59125/'); // 'http://192.0.2.10:59125'
 */
export function normalizeBaseUrl(value) {
  let raw = text(value);
  if (raw === '') {
    return null;
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    raw = `http://${raw}`;
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    return null;
  }
  // An endpoint pasted from the documentation of MaryTTS: the address is the server.
  const path = url.pathname.replace(/\/+$/, '').replace(/\/(process|voices|locales|version)$/, '');
  return `${url.origin}${path}`;
}

/**
 * Normalize the raw configuration sent by Gladys.
 * @param {Record<string, unknown>} [raw] - Values from the configuration form.
 * @returns {{baseUrl: string|null, invalid: boolean, voices: Record<string, string>, speed: string, effect: string}}
 *   `invalid`: something typed in the address that is not a usable address.
 * @example
 * normalizeConfig({ base_url: 'mary.lan:59125' }).baseUrl; // 'http://mary.lan:59125'
 */
export function normalizeConfig(raw = {}) {
  const value = raw ?? {};
  const baseUrl = normalizeBaseUrl(value.base_url);
  return {
    baseUrl,
    invalid: baseUrl === null && text(value.base_url) !== '',
    voices: Object.fromEntries(LANGUAGES.map((lang) => [lang, text(value[`voice_${lang}`])])),
    speed: Object.hasOwn(SPEEDS, value.speed) ? value.speed : DEFAULT_CONFIG.speed,
    effect: Object.hasOwn(EFFECTS, value.effect) ? value.effect : DEFAULT_CONFIG.effect,
  };
}

/**
 * The language of a request, as one of LANGUAGES: `fr-FR`, `FR` and `fr_FR`
 * are `fr`; unknown or another language gives the fallback.
 * @param {unknown} language - Language Gladys sent, null when unknown.
 * @returns {string} A code of LANGUAGES.
 */
export function requestLanguage(language) {
  if (typeof language !== 'string') {
    return FALLBACK_LANGUAGE;
  }
  const base = language.trim().toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.includes(base) ? base : FALLBACK_LANGUAGE;
}

/**
 * The language of a MaryTTS locale: `en_US` is `en`.
 * @param {string} locale - A locale of `/voices`.
 * @returns {string} The language code, lower case.
 */
export function localeLanguage(locale) {
  return String(locale).toLowerCase().split(/[-_]/)[0];
}

/**
 * The voice that speaks a language: the one set for it, else the first voice
 * of the server in that language.
 * @param {{voices: Record<string, string>}} settings - Normalized settings.
 * @param {string} language - A code of LANGUAGES.
 * @param {Array<{name: string, locale: string}>} available - The voices of the server.
 * @returns {{name: string, locale: string}|{missing: 'unknown_voice', name: string}|{missing: 'no_voice'}}
 *   The voice, or why there is none.
 * @example
 * pickVoice({ voices: { fr: '' } }, 'fr', [{ name: 'upmc-pierre-hsmm', locale: 'fr' }]);
 * // { name: 'upmc-pierre-hsmm', locale: 'fr' }
 */
export function pickVoice(settings, language, available) {
  const chosen = settings.voices[language] ?? '';
  if (chosen) {
    const found = available.find((voice) => voice.name.toLowerCase() === chosen.toLowerCase());
    return found ?? { missing: 'unknown_voice', name: chosen };
  }
  const own = available.find((voice) => localeLanguage(voice.locale) === language);
  return own ?? { missing: 'no_voice' };
}
