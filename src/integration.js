// -----------------------------------------------------------------------------
// MaryTts: everything the SDK handlers of src/app.js call.
//
// - applyConfig(): takes the settings, then checks the server (`/version` and
//   `/voices`, never a synthesis), shown as the status in Supervision.
//   Repeated every 5 minutes, so the scene triggers `server_offline` /
//   `server_online` follow the server, and the voice list stays fresh. Never
//   throws.
// - handleSynthesize(): turns a text Gladys wants spoken into a clip. Throwing
//   acks the command as failed: the scene action fails visibly.
// - testVoice(), listVoices(), checkServer(): the buttons of the
//   configuration screen.
//
// A clip already made (same text, voice, speed and effect) is served from
// memory, and identical requests running at the same time (one announcement
// on several speakers) share one synthesis.
// -----------------------------------------------------------------------------

import { logger as defaultLogger } from '@gladysassistant/integration-sdk';
import {
  EFFECTS,
  LANGUAGES,
  SPEEDS,
  localeLanguage,
  normalizeConfig,
  pickVoice,
  requestLanguage,
} from './config.js';
import { MaryTtsClient } from './client.js';

// Clips kept in memory (a WAV of 10 seconds at 48 kHz makes about 960 KB).
export const CACHE_SIZE = 16;
// And at most this many bytes of them: the sandbox has 256 MB.
export const CACHE_BYTES = 20 * 1000 * 1000;
// Period of the check of the server, for the status and the scene triggers.
export const CHECK_INTERVAL_MS = 5 * 60 * 1000;

// Time a synthesis may take in all, voice list included (Gladys waits 30 s),
// and the bound of a voice list read on that path.
export const SPEECH_BUDGET_MS = 26_000;
export const VOICES_ON_SPEECH_TIMEOUT_MS = 5_000;

// The failure a synthesis reports as the server being down. The others concern
// one request: the periodic check tells about the server.
const SPEECH_OFFLINE_ERRORS = ['unreachable'];

export const MESSAGES = {
  not_configured: {
    en: 'Enter the address of the MaryTTS server in the configuration, then save.',
    fr: "Saisissez l'adresse du serveur MaryTTS dans la configuration, puis enregistrez.",
    de: 'Gib die Adresse des MaryTTS-Servers in der Konfiguration ein und speichere.',
    es: 'Introduzca la dirección del servidor MaryTTS en la configuración y guarde.',
  },
  invalid_url: {
    en: 'The server address is not valid: http:// or https://, without user name or password.',
    fr: "L'adresse du serveur n'est pas valide : http:// ou https://, sans nom d'utilisateur ni mot de passe.",
    de: 'Die Serveradresse ist ungültig: http:// oder https://, ohne Benutzername und Passwort.',
    es: 'La dirección del servidor no es válida: http:// o https://, sin nombre de usuario ni contraseña.',
  },
  unreachable: {
    en: 'The MaryTTS server cannot be reached: check its address and that it is running.',
    fr: "Le serveur MaryTTS est injoignable : vérifiez son adresse et qu'il est démarré.",
    de: 'Der MaryTTS-Server ist nicht erreichbar: Prüfe seine Adresse und ob er läuft.',
    es: 'No se puede acceder al servidor MaryTTS: compruebe su dirección y que esté en marcha.',
  },
  timeout: {
    en: 'The MaryTTS server does not answer in time: keep announcements short (Gladys waits 30 seconds).',
    fr: 'Le serveur MaryTTS ne répond pas à temps : gardez des annonces courtes (Gladys attend 30 secondes).',
    de: 'Der MaryTTS-Server antwortet nicht rechtzeitig: Halte Durchsagen kurz (Gladys wartet 30 Sekunden).',
    es: 'El servidor MaryTTS no responde a tiempo: mantenga los anuncios cortos (Gladys espera 30 segundos).',
  },
  health_timeout: {
    en: 'The MaryTTS server does not answer in time: check that it is not overloaded.',
    fr: "Le serveur MaryTTS ne répond pas à temps : vérifiez qu'il n'est pas surchargé.",
    de: 'Der MaryTTS-Server antwortet nicht rechtzeitig: Prüfe, ob er überlastet ist.',
    es: 'El servidor MaryTTS no responde a tiempo: compruebe que no esté sobrecargado.',
  },
  not_found: {
    en: 'No MaryTTS server at this address: check the port (59125 by default) and the path.',
    fr: 'Pas de serveur MaryTTS à cette adresse : vérifiez le port (59125 par défaut) et le chemin.',
    de: 'Kein MaryTTS-Server unter dieser Adresse: Prüfe den Port (standardmäßig 59125) und den Pfad.',
    es: 'No hay ningún servidor MaryTTS en esta dirección: compruebe el puerto (59125 por defecto) y la ruta.',
  },
  rejected: {
    en: 'The MaryTTS server refuses the request. Check its logs.',
    fr: 'Le serveur MaryTTS refuse la requête. Consultez ses journaux.',
    de: 'Der MaryTTS-Server lehnt die Anfrage ab. Sieh dir seine Logs an.',
    es: 'El servidor MaryTTS rechaza la solicitud. Consulte sus registros.',
  },
  unknown_voice: {
    en: 'The voice set for this language is not installed on the MaryTTS server: “Show the voices” lists them.',
    fr: "La voix choisie pour cette langue n'est pas installée sur le serveur MaryTTS : « Afficher les voix » les liste.",
    de: 'Die für diese Sprache gewählte Stimme ist auf dem MaryTTS-Server nicht installiert: „Stimmen anzeigen“ listet sie auf.',
    es: 'La voz elegida para este idioma no está instalada en el servidor MaryTTS: «Mostrar las voces» las enumera.',
  },
  no_voice: {
    en: 'The MaryTTS server has no voice in this language: install one, or set any voice for this language in the configuration.',
    fr: "Le serveur MaryTTS n'a aucune voix dans cette langue : installez-en une, ou choisissez n'importe quelle voix pour cette langue dans la configuration.",
    de: 'Der MaryTTS-Server hat keine Stimme in dieser Sprache: Installiere eine oder wähle in der Konfiguration irgendeine Stimme für diese Sprache.',
    es: 'El servidor MaryTTS no tiene ninguna voz en este idioma: instale una o elija cualquier voz para este idioma en la configuración.',
  },
  server: {
    en: 'The MaryTTS server is failing (server error). Check its logs.',
    fr: 'Le serveur MaryTTS est en panne (erreur serveur). Consultez ses journaux.',
    de: 'Der MaryTTS-Server hat eine Störung (Serverfehler). Sieh dir seine Logs an.',
    es: 'El servidor MaryTTS falla (error del servidor). Consulte sus registros.',
  },
  invalid_response: {
    en: 'The server at this address does not answer as MaryTTS does (version, voices or WAV sound).',
    fr: 'Le serveur à cette adresse ne répond pas comme MaryTTS (version, voix ou son WAV).',
    de: 'Der Server unter dieser Adresse antwortet nicht wie MaryTTS (Version, Stimmen oder WAV-Ton).',
    es: 'El servidor en esta dirección no responde como MaryTTS (versión, voces o sonido WAV).',
  },
  too_long: {
    en: 'The clip is over the 5 MB Gladys accepts: split the announcement.',
    fr: 'Le clip dépasse les 5 Mo que Gladys accepte : découpez l’annonce.',
    de: 'Der Clip ist größer als die 5 MB, die Gladys annimmt: Teile die Durchsage auf.',
    es: 'El clip supera los 5 MB que acepta Gladys: divida el anuncio.',
  },
  empty: {
    en: 'There is nothing to say in the text.',
    fr: "Il n'y a rien à dire dans le texte.",
    de: 'Im Text gibt es nichts zu sagen.',
    es: 'No hay nada que decir en el texto.',
  },
};

// Sentence of the "Test the voice" button, per language.
export const SAMPLES = {
  fr: 'Bonjour, ici Gladys. La porte du garage est ouverte.',
  en: 'Hello, this is Gladys. The garage door is open.',
  de: 'Hallo, hier ist Gladys. Das Garagentor ist offen.',
  es: 'Hola, soy Gladys. La puerta del garaje está abierta.',
};

const LANGUAGE_NAMES = {
  en: { fr: 'French', en: 'English', de: 'German', es: 'Spanish' },
  fr: { fr: 'français', en: 'anglais', de: 'allemand', es: 'espagnol' },
  de: { fr: 'Französisch', en: 'Englisch', de: 'Deutsch', es: 'Spanisch' },
  es: { fr: 'francés', en: 'inglés', de: 'alemán', es: 'español' },
};

const localized = (build) => Object.fromEntries(LANGUAGES.map((l) => [l, build(l)]));
const decimal = (value, lang) => {
  const text = value.toFixed(1);
  return lang === 'en' ? text : text.replace('.', ',');
};
const NONE = { en: 'none', fr: 'aucune', de: 'keine', es: 'ninguna' };
// The labels of the `voice_<language>` fields of the manifest, per interface language.
const FIELD_LABELS = {
  en: {
    fr: 'Voice for French',
    en: 'Voice for English',
    de: 'Voice for German',
    es: 'Voice for Spanish',
  },
  fr: {
    fr: 'Voix pour le français',
    en: "Voix pour l'anglais",
    de: "Voix pour l'allemand",
    es: "Voix pour l'espagnol",
  },
  de: {
    fr: 'Stimme für Französisch',
    en: 'Stimme für Englisch',
    de: 'Stimme für Deutsch',
    es: 'Stimme für Spanisch',
  },
  es: {
    fr: 'Voz para el francés',
    en: 'Voz para el inglés',
    de: 'Voz para el alemán',
    es: 'Voz para el español',
  },
};

/**
 * Status shown in Supervision once the server answered.
 * @param {string} version - Version of MaryTTS.
 * @param {number} count - How many voices.
 * @returns {{en: string, fr: string, de: string, es: string}} The message.
 */
export function readyMessage(version, count) {
  return {
    en: `The MaryTTS ${version} server answers, with ${count} voices.`,
    fr: `Le serveur MaryTTS ${version} répond, avec ${count} voix.`,
    de: `Der MaryTTS-${version}-Server antwortet, mit ${count} Stimmen.`,
    es: `El servidor MaryTTS ${version} responde, con ${count} voces.`,
  };
}

/**
 * Answer of the "Test the voice" button.
 * @param {{language: string, voice: string, seconds: number, ms: number}} test - What was spoken.
 * @returns {{en: string, fr: string, de: string, es: string}} The message.
 */
export function testMessage({ language, voice, seconds, ms }) {
  const name = (lang) => LANGUAGE_NAMES[lang][language];
  return localized((lang) => {
    const audio = decimal(seconds, lang);
    const made = decimal(ms / 1000, lang);
    return {
      en: `Test sentence spoken in ${name('en')} with the voice "${voice}": ${audio} s of sound made in ${made} s. Select MaryTTS on the Artificial Intelligence page of Gladys.`,
      fr: `Phrase de test dite en ${name('fr')} avec la voix « ${voice} » : ${audio} s de son en ${made} s. Choisissez MaryTTS sur la page Intelligence Artificielle de Gladys.`,
      de: `Testsatz auf ${name('de')} mit der Stimme „${voice}“ gesprochen: ${audio} s Ton in ${made} s. Wähle MaryTTS auf der Seite Künstliche Intelligenz von Gladys.`,
      es: `Frase de prueba dicha en ${name('es')} con la voz «${voice}»: ${audio} s de sonido en ${made} s. Elija MaryTTS en la página Inteligencia artificial de Gladys.`,
    }[lang];
  });
}

/**
 * Answer of the "Show the voices" button.
 * @param {Array<{name: string, locale: string, gender: string}>} voices - The voices of the server.
 * @param {string|null} language - The language asked, null for all.
 * @returns {{en: string, fr: string, de: string, es: string}} The message.
 */
export function voicesMessage(voices, language) {
  const of = (lang) => voices.filter((voice) => localeLanguage(voice.locale) === lang);
  if (language) {
    const own = of(language)
      .map((voice) => `${voice.name} (${[voice.locale, voice.gender].filter(Boolean).join(', ')})`)
      .join(', ');
    return localized((lang) => {
      const languageName = LANGUAGE_NAMES[lang][language];
      const list = own || NONE[lang];
      const field = FIELD_LABELS[lang][language];
      return {
        en: `Voices in ${languageName}: ${list}. Copy a name into “${field}”.`,
        fr: `Voix en ${languageName} : ${list}. Copiez un nom dans « ${field} ».`,
        de: `Stimmen auf ${languageName}: ${list}. Kopiere einen Namen in „${field}“.`,
        es: `Voces en ${languageName}: ${list}. Copie un nombre en «${field}».`,
      }[lang];
    });
  }
  const others = [
    ...new Set(
      voices.map((voice) => localeLanguage(voice.locale)).filter((l) => !LANGUAGES.includes(l)),
    ),
  ].join(', ');
  return localized((lang) => {
    // French puts a space before the colon; every list starts with a capital.
    const colon = lang === 'fr' ? ' : ' : ': ';
    const title = (word) => word.charAt(0).toUpperCase() + word.slice(1);
    const parts = LANGUAGES.map((code) => {
      const names = of(code).map((voice) => voice.name);
      return `${title(LANGUAGE_NAMES[lang][code])}${colon}${names.join(', ') || NONE[lang]}`;
    });
    const otherLabel = {
      en: 'Other languages',
      fr: 'Autres langues',
      de: 'Andere Sprachen',
      es: 'Otros idiomas',
    }[lang];
    const rest = others ? `${otherLabel}${colon}${others}.` : '';
    return `${parts.join('. ')}. ${rest}`.trim();
  });
}

/**
 * Answer of the "Check the server" button.
 * @param {string} version - Version of MaryTTS.
 * @param {Array<{name: string, locale: string}>} voices - The voices of the server.
 * @returns {{en: string, fr: string, de: string, es: string}} The message.
 */
export function serverMessage(version, voices) {
  const count = (code) => voices.filter((voice) => localeLanguage(voice.locale) === code).length;
  return localized((lang) => {
    const counts = LANGUAGES.map((code) => `${LANGUAGE_NAMES[lang][code]} ${count(code)}`).join(
      ', ',
    );
    return {
      en: `The MaryTTS ${version} server answers. ${voices.length} voices, of which: ${counts}.`,
      fr: `Le serveur MaryTTS ${version} répond. ${voices.length} voix, dont : ${counts}.`,
      de: `Der MaryTTS-${version}-Server antwortet. ${voices.length} Stimmen, davon: ${counts}.`,
      es: `El servidor MaryTTS ${version} responde. ${voices.length} voces, de ellas: ${counts}.`,
    }[lang];
  });
}

/**
 * The message of a failure, for the administrator.
 * @param {unknown} err - Usually a SpeechError.
 * @returns {{en: string, fr: string, de: string, es: string}} The message.
 */
export function describeError(err) {
  return MESSAGES[err?.kind] ?? MESSAGES.unreachable;
}

/**
 * Actions and synthesis fail with the actionable text in four languages:
 * Gladys shows `message` in the user's language, in red.
 */
export class ActionFailure extends Error {
  /**
   * @param {{en: string, fr: string, de: string, es: string}} text - The message.
   * @param {unknown} [cause] - The failure behind it.
   */
  constructor(text, cause) {
    super(text.en, { cause });
    this.message = text;
  }
}

/**
 * The error a failed command acks: the actionable text, and the technical
 * detail in brackets.
 * @param {Error & {kind?: string}} err - The failure.
 * @returns {ActionFailure} The error to throw.
 */
function failure(err) {
  const text = describeError(err);
  return new ActionFailure(
    localized((lang) => `${text[lang]} [${err.message}]`),
    err,
  );
}

class LocalError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

export class MaryTts {
  /**
   * @param {object} gladys - The SDK instance (GladysIntegration).
   * @param {object} [deps]
   * @param {MaryTtsClient} [deps.client] - Injectable for tests.
   * @param {{info: Function, warn: Function, debug: Function}} [deps.logger] - Injectable for tests.
   * @param {() => number} [deps.now] - Clock, injectable for tests.
   * @param {boolean} [deps.timers] - Whether to check the server periodically.
   */
  constructor(
    gladys,
    { client = new MaryTtsClient(), logger = defaultLogger, now = Date.now, timers = true } = {},
  ) {
    this.gladys = gladys;
    this.client = client;
    this.logger = logger;
    this.now = now;
    this.timers = timers;
    this.timer = null;
    this.settings = normalizeConfig({});
    this.loaded = false;
    this.loading = null;
    // Bumped by every configuration: a clip or a voice list from older settings is not kept.
    this.generation = 0;
    this.cache = new Map();
    this.inFlight = new Map();
    // The voices of the server, refreshed at each check; null until read.
    this.voices = null;
    this.status = null;
    // Whether the server answered at the last contact: true, false, or
    // undefined before the first one (or without an address).
    this.online = undefined;
    // Checks in a row that ran out of time.
    this.slowChecks = 0;
  }

  /**
   * Take the settings into account, then check the server.
   * @param {Record<string, unknown>} rawConfig - Configuration from the SDK.
   * @returns {Promise<void>} Never rejects.
   */
  async applyConfig(rawConfig) {
    // Gladys may have lost the status (core restarted): publish it again.
    this.status = null;
    this.useConfig(rawConfig);
    this.startTimer();
    await this.check();
  }

  /**
   * Take the settings into account, synchronously.
   * @param {Record<string, unknown>} rawConfig - Configuration from the SDK.
   * @returns {void}
   */
  useConfig(rawConfig) {
    this.settings = normalizeConfig(rawConfig);
    this.loaded = true;
    this.generation += 1;
    this.cache.clear();
    this.inFlight.clear();
    this.voices = null;
    const { baseUrl, voices, speed, effect } = this.settings;
    const chosen = LANGUAGES.filter((lang) => voices[lang])
      .map((lang) => `${lang}=${voices[lang]}`)
      .join(', ');
    this.logger.info(
      `Settings: ${baseUrl ?? 'no server'}, voices ${chosen || 'automatic'}, speed ${speed}, effect ${effect}`,
    );
  }

  /** Check the server every CHECK_INTERVAL_MS, once. */
  startTimer() {
    if (!this.timers || this.timer) {
      return;
    }
    this.timer = setInterval(() => this.check(), CHECK_INTERVAL_MS);
    this.timer.unref?.();
  }

  /** Stop the periodic check (shutdown, tests). */
  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * Check the server with `/version` and `/voices`, shown as the status.
   * @returns {Promise<{version: string, voices: Array<{name: string, locale: string, gender: string}>}|null>}
   *   What the server said, null when it failed. Never rejects.
   */
  async check() {
    const { settings, generation } = this;
    if (settings.invalid || !settings.baseUrl) {
      this.online = undefined;
      await this.reportStatus(
        false,
        settings.invalid ? MESSAGES.invalid_url : MESSAGES.not_configured,
      );
      return null;
    }
    let version;
    let voices;
    try {
      version = await this.client.version(settings.baseUrl);
      voices = await this.client.voices(settings.baseUrl);
    } catch (err) {
      if (generation === this.generation) {
        const slow = err?.kind === 'timeout';
        this.slowChecks = slow ? this.slowChecks + 1 : 0;
        // A server busy with a long synthesis may miss one check: only a
        // second slow check in a row is an outage (and fires the trigger).
        if (slow && this.slowChecks < 2 && this.online === true) {
          this.logger.debug('The MaryTTS server was slow to answer the check');
          return null;
        }
        // A check that runs out of time is no long text: its own message.
        const reason = slow ? Object.assign(err, { kind: 'health_timeout' }) : err;
        await this.markOffline(reason);
      }
      return null;
    }
    if (generation !== this.generation) {
      return null;
    }
    this.slowChecks = 0;
    this.voices = voices;
    this.logger.debug(`Server checked: MaryTTS ${version}, ${voices.length} voices`);
    await this.markOnline(readyMessage(version, voices.length));
    return { version, voices };
  }

  /**
   * Read the configuration when a command arrives before the SDK
   * resynchronized it.
   * @returns {Promise<void>}
   */
  async load() {
    if (this.loaded) {
      return;
    }
    this.loading ??= this.gladys.getConfig().then(
      (config) => {
        this.useConfig(config);
        this.startTimer();
      },
      (err) => {
        this.loading = null;
        throw err;
      },
    );
    await this.loading;
  }

  /**
   * The voices of the server: the list of the last check, else read now.
   * @param {{timeoutMs?: number}} [options] - Bound of the request, when one is needed.
   * @returns {Promise<Array<{name: string, locale: string, gender: string}>>} The voices.
   * @throws {ActionFailure} When the server cannot tell.
   */
  async availableVoices({ timeoutMs } = {}) {
    if (this.voices) {
      return this.voices;
    }
    const { settings, generation } = this;
    this.assertConfigured();
    try {
      const voices = await this.client.voices(settings.baseUrl, { timeoutMs });
      if (generation === this.generation) {
        this.voices = voices;
      }
      return voices;
    } catch (err) {
      if (generation === this.generation && SPEECH_OFFLINE_ERRORS.includes(err?.kind)) {
        await this.markOffline(err);
      }
      throw failure(err);
    }
  }

  /**
   * Fail when no usable address is set.
   * @throws {ActionFailure}
   */
  assertConfigured() {
    if (this.settings.invalid) {
      throw failure(new LocalError('invalid_url', 'invalid server address'));
    }
    if (!this.settings.baseUrl) {
      throw failure(new LocalError('not_configured', 'no server address configured'));
    }
  }

  /**
   * Synthesize a text Gladys wants spoken.
   * @param {string} text - The text (≤ 2,000 characters, capped by Gladys).
   * @param {string|null} language - Language of the requesting user, null when unknown.
   * @returns {Promise<string>} The clip, as `audio/wav;base64,…`.
   * @throws {Error} When no clip can be made.
   */
  async handleSynthesize(text, language) {
    try {
      await this.load();
      const { audio, type } = await this.speak(
        typeof text === 'string' ? text : '',
        requestLanguage(language),
      );
      return `${type};base64,${audio.toString('base64')}`;
    } catch (err) {
      // The failed ack only reaches the Gladys server log, as a text (the core
      // does not localize a synthesis error): say it here too, in English.
      const text = err.message?.en ?? err.message;
      this.logger.warn(`Speech not synthesized: ${text}`);
      throw new Error(text, { cause: err });
    }
  }

  /**
   * The "Test the voice" button: speaks a sentence with the saved settings.
   * @param {{language?: string}} [fields] - The language to test (French by default).
   * @returns {Promise<{en: string, fr: string, de: string, es: string}>} The message.
   * @throws {ActionFailure} When no clip can be made.
   */
  async testVoice(fields = {}) {
    await this.load();
    const language = requestLanguage(fields?.language);
    const start = this.now();
    // Never from memory: the button must really reach the server.
    const clip = await this.speak(SAMPLES[language], language, { fresh: true });
    const test = { language, voice: clip.voice, seconds: clip.seconds, ms: this.now() - start };
    this.logger.info(
      `Voice tested: ${test.voice} (${language}), ${test.seconds.toFixed(1)} s of sound in ${test.ms} ms`,
    );
    return testMessage(test);
  }

  /**
   * The "Show the voices" button: the voices installed on the server.
   * @param {{language?: string}} [fields] - The language, all when absent.
   * @returns {Promise<{en: string, fr: string, de: string, es: string}>} The message.
   * @throws {ActionFailure} When the server cannot tell.
   */
  async listVoices(fields = {}) {
    await this.load();
    const language = fields?.language ? requestLanguage(fields.language) : null;
    // Never from memory: a voice installed since the last check shows up.
    this.voices = null;
    const voices = await this.availableVoices();
    this.logger.info(`Voices listed${language ? ` (${language})` : ''}: ${voices.length}`);
    return voicesMessage(voices, language);
  }

  /**
   * The "Check the server" button: version and voices, and the status.
   * @returns {Promise<{en: string, fr: string, de: string, es: string}>} The message.
   * @throws {ActionFailure} When the server does not answer as MaryTTS.
   */
  async checkServer() {
    await this.load();
    this.assertConfigured();
    const { settings } = this;
    let version;
    let voices;
    try {
      version = await this.client.version(settings.baseUrl);
      voices = await this.client.voices(settings.baseUrl);
    } catch (err) {
      if (settings === this.settings) {
        await this.markOffline(
          err?.kind === 'timeout' ? Object.assign(err, { kind: 'health_timeout' }) : err,
        );
      }
      throw failure(err);
    }
    if (settings === this.settings) {
      this.voices = voices;
      await this.markOnline(readyMessage(version, voices.length));
    }
    this.logger.info(`Server checked: MaryTTS ${version}, ${voices.length} voices`);
    return serverMessage(version, voices);
  }

  /**
   * The clip of a text: from memory, from a synthesis already running, or
   * from the server. Reports the server's state as the status.
   * @param {string} text - The text.
   * @param {string} language - A code of LANGUAGES.
   * @param {{fresh?: boolean}} [options] - `fresh`: ask the server even when the clip is known.
   * @returns {Promise<{audio: Buffer, type: string, seconds: number, voice: string}>} The clip.
   * @throws {ActionFailure} The actionable failure.
   */
  async speak(text, language, { fresh = false } = {}) {
    const { settings, generation } = this;
    const input = text.trim();
    if (!/[\p{L}\p{N}]/u.test(input)) {
      throw failure(new LocalError('empty', 'nothing to say in the text'));
    }
    this.assertConfigured();
    // Gladys waits 30 s in all: a voice list read on this path shortens the
    // time left for the synthesis.
    const start = this.now();
    const available = await this.availableVoices({ timeoutMs: VOICES_ON_SPEECH_TIMEOUT_MS });
    const voice = pickVoice(settings, language, available);
    if (voice.missing === 'unknown_voice') {
      throw failure(new LocalError('unknown_voice', `voice "${voice.name}" not installed`));
    }
    if (voice.missing) {
      throw failure(new LocalError('no_voice', `no voice for ${language} on the server`));
    }
    const key = JSON.stringify([voice.name, settings.speed, settings.effect, input]);
    const cached = fresh ? null : this.cache.get(key);
    if (cached) {
      this.logger.debug(`Clip served from memory (${input.length} characters)`);
      return cached;
    }
    let pending = fresh ? null : this.inFlight.get(key);
    if (!pending) {
      pending = this.client
        .speak(settings.baseUrl, {
          text: input,
          voice,
          rate: SPEEDS[settings.speed],
          effect: EFFECTS[settings.effect],
          timeoutMs: Math.max(1000, SPEECH_BUDGET_MS - (this.now() - start)),
        })
        .then((clip) => ({ ...clip, voice: voice.name }));
      this.inFlight.set(key, pending);
      pending
        .finally(() => {
          if (this.inFlight.get(key) === pending) {
            this.inFlight.delete(key);
          }
        })
        .catch(() => {});
    }

    let clip;
    try {
      clip = await pending;
    } catch (err) {
      // A synthesis that runs out of time or a voice refused says nothing of
      // the server: the periodic check tells about it.
      if (generation === this.generation && SPEECH_OFFLINE_ERRORS.includes(err?.kind)) {
        await this.markOffline(err);
      }
      throw failure(err);
    }
    if (generation === this.generation && this.online === false) {
      // Back after an outage: the check refines the status.
      this.check();
    }
    if (generation === this.generation) {
      this.cache.set(key, clip);
      let bytes = [...this.cache.values()].reduce((sum, kept) => sum + kept.audio.length, 0);
      while (this.cache.size > CACHE_SIZE || (bytes > CACHE_BYTES && this.cache.size > 1)) {
        const oldest = this.cache.keys().next().value;
        bytes -= this.cache.get(oldest).audio.length;
        this.cache.delete(oldest);
      }
    }
    this.logger.debug(
      `Clip synthesized with "${voice.name}": ${input.length} characters, ${clip.seconds.toFixed(1)} s, ${clip.audio.length} bytes${clip.resampled ? ` resampled to ${clip.sampleRate} Hz` : ''}`,
    );
    return clip;
  }

  /**
   * The server answers: status, and the `server_online` trigger after an outage.
   * @param {{en: string, fr: string, de: string, es: string}} message - The status.
   * @returns {Promise<void>}
   */
  async markOnline(message) {
    const was = this.online;
    this.online = true;
    if (was === false) {
      this.logger.info('The MaryTTS server answers again');
      await this.fire('server_online');
    } else if (was === undefined) {
      this.logger.info('The MaryTTS server answers');
    }
    await this.reportStatus(true, message);
  }

  /**
   * The server fails: status, and the `server_offline` trigger once per outage.
   * @param {Error & {kind?: string}} err - The failure.
   * @returns {Promise<void>}
   */
  async markOffline(err) {
    const was = this.online;
    this.online = false;
    if (was !== false) {
      this.logger.warn(`The MaryTTS server is unavailable: ${err?.message}`);
      await this.fire('server_offline');
    }
    await this.reportStatus(false, describeError(err));
  }

  /**
   * Fire a scene trigger; a failure is logged, never thrown.
   * @param {string} key - The trigger key of the manifest.
   * @returns {Promise<void>}
   */
  async fire(key) {
    try {
      await this.gladys.publishSceneEvent(key);
    } catch (err) {
      this.logger.warn(`Could not fire the ${key} scene trigger: ${err.message}`);
    }
  }

  /**
   * Publish the status, only when it changes. A failure is logged, never thrown.
   * @param {boolean} connected - Whether the server answers.
   * @param {{en: string, fr: string, de: string, es: string}} message - Shown to the administrator.
   * @returns {Promise<void>}
   */
  async reportStatus(connected, message) {
    if (this.status?.connected === connected && this.status?.message.en === message.en) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(connected, message);
      // Only once published: a failed one is tried again at the next check.
      this.status = { connected, message };
    } catch (statusErr) {
      this.logger.warn(`Unable to publish the status: ${statusErr.message}`);
    }
  }
}
