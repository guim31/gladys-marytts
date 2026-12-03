import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { MaryTtsClient } from '../src/client.js';
import { CACHE_SIZE, MESSAGES, MaryTts } from '../src/integration.js';
import { MAX_CLIP_BYTES } from '../src/wav.js';
import {
  ANSWERS,
  CLIPS,
  fakeServer,
  html,
  recordingLogger,
  text,
  wav,
} from './helpers/fakeServer.js';

const BASE = 'http://192.0.2.10:59125';

async function setup({ config = { base_url: BASE }, routes, now } = {}) {
  const gladys = createFakeGladys({ config });
  const fetch = fakeServer(routes);
  const { logger, lines } = recordingLogger();
  const tts = new MaryTts(gladys, {
    client: new MaryTtsClient({ fetch }),
    logger,
    now,
    timers: false,
  });
  registerHandlers(gladys, tts, { logger });
  await gladys.connect();
  return { gladys, fetch, tts, lines };
}

const decoded = (ack) => {
  const [type, payload] = ack.data.audio.split(';base64,');
  return { type, audio: Buffer.from(payload, 'base64') };
};
const triggers = (gladys) => gladys.fake.sceneEvents.map((event) => event.key ?? event.type);
const refused = () => {
  throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
};

test('at startup, /version and /voices check the server, without any synthesis', async () => {
  const { gladys, fetch, lines } = await setup();
  assert.deepEqual(
    fetch.calls.map((call) => call.url.href),
    [`${BASE}/version`, `${BASE}/voices`],
  );
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, true);
  assert.equal(status.message.fr, 'Le serveur MaryTTS 5.2 répond, avec 19 voix.');
  assert.ok(lines.info.includes('The MaryTTS server answers'));
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('without an address, the status asks for one and nothing is requested', async () => {
  const { gladys, fetch } = await setup({ config: {} });
  assert.equal(fetch.calls.length, 0);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.not_configured,
  });
  const ack = await gladys.fake.ttsSynthesize('Bonjour.', 'fr');
  assert.equal(ack.success, false);
  assert.match(ack.error, /Enter the address/);
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('an address that cannot be used is said so, not taken for an empty one', async () => {
  const { gladys, fetch } = await setup({
    config: { base_url: 'http://user:pass@192.0.2.10:59125' },
  });
  assert.equal(fetch.calls.length, 0);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.invalid_url,
  });
  const ack = await gladys.fake.action('check_server');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /n'est pas valide/);
});

test('a text becomes a WAV with exact sizes, spoken by the voice of the language', async () => {
  const { gladys, fetch } = await setup({
    config: { base_url: BASE, voice_en: 'cmu-slt-hsmm' },
  });
  const fr = await gladys.fake.ttsSynthesize('La porte est ouverte.', 'fr-FR');
  assert.equal(fr.success, true);
  const { type, audio } = decoded(fr);
  assert.equal(type, 'audio/wav');
  assert.equal(audio.length, CLIPS.ouiFr.length);
  assert.equal(audio.readUInt32LE(40), audio.length - 44);
  assert.deepEqual(
    [fetch.speech().at(-1).form.VOICE, fetch.speech().at(-1).form.LOCALE],
    ['upmc-pierre-hsmm', 'fr'],
  );

  const en = await gladys.fake.ttsSynthesize('The door is open.', 'en');
  assert.equal(decoded(en).audio.readUInt32LE(24), 48000);
  assert.deepEqual(
    [fetch.speech().at(-1).form.VOICE, fetch.speech().at(-1).form.LOCALE],
    ['cmu-slt-hsmm', 'en_US'],
  );
  // German: the first German voice of the server.
  await gladys.fake.ttsSynthesize('Die Tür ist offen.', 'de');
  assert.equal(fetch.speech().at(-1).form.VOICE, 'dfki-pavoque-neutral-hsmm');
  // Unknown language: French.
  await gladys.fake.ttsSynthesize('Annonce.', null);
  assert.equal(fetch.speech().at(-1).form.VOICE, 'upmc-pierre-hsmm');
  // The voice list of the check is reused: no /voices per announcement.
  assert.equal(fetch.calls.filter((call) => call.path === '/voices').length, 1);
});

test('Spanish fails clearly without a voice set for it, and works with one', async () => {
  const { gladys, fetch } = await setup();
  const ack = await gladys.fake.ttsSynthesize('Hola.', 'es');
  assert.equal(ack.success, false);
  assert.match(ack.error, /no voice in this language/);
  assert.equal(fetch.speech().length, 0);
  await gladys.fake.configUpdated({ base_url: BASE, voice_es: 'upmc-jessica-hsmm' });
  assert.equal((await gladys.fake.ttsSynthesize('Hola.', 'es')).success, true);
  assert.equal(fetch.speech().at(-1).form.VOICE, 'upmc-jessica-hsmm');
});

test('a voice not installed fails that language only: the status stays green', async () => {
  const { gladys, fetch } = await setup({ config: { base_url: BASE, voice_de: 'nobody' } });
  const ack = await gladys.fake.ttsSynthesize('Hallo.', 'de');
  assert.equal(ack.success, false);
  assert.match(ack.error, /not installed.*Show the voices/);
  assert.equal(fetch.speech().length, 0);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal((await gladys.fake.ttsSynthesize('Bonjour.', 'fr')).success, true);
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('speed and effect of the settings reach the server', async () => {
  const { gladys, fetch } = await setup({
    config: { base_url: BASE, speed: 'faster', effect: 'whisper' },
  });
  await gladys.fake.ttsSynthesize('Chut.', 'fr');
  const { form } = fetch.speech().at(-1);
  assert.equal(form.INPUT_TYPE, 'SSML');
  assert.match(form.INPUT_TEXT, /<prosody rate="\+40%">Chut\.<\/prosody>/);
  assert.equal(form.effect_Whisper_selected, 'on');
});

test('the same announcement on several speakers is asked once, then served from memory', async () => {
  const { gladys, fetch, tts } = await setup();
  const acks = await Promise.all([
    gladys.fake.ttsSynthesize('Le linge est sec.', 'fr'),
    gladys.fake.ttsSynthesize('Le linge est sec.', 'fr'),
  ]);
  assert.ok(acks.every((ack) => ack.success));
  assert.equal(fetch.speech().length, 1);
  await gladys.fake.ttsSynthesize(' Le linge est sec. ', 'fr');
  assert.equal(fetch.speech().length, 1);

  for (let i = 0; i <= CACHE_SIZE; i += 1) {
    await gladys.fake.ttsSynthesize(`Texte ${i}.`, 'fr');
  }
  assert.equal(tts.cache.size, CACHE_SIZE);
  // New settings forget every clip.
  await gladys.fake.configUpdated({ base_url: BASE, voice_fr: 'enst-camille-hsmm' });
  assert.equal(tts.cache.size, 0);
  await gladys.fake.ttsSynthesize('Le linge est sec.', 'fr');
  assert.equal(fetch.speech().at(-1).form.VOICE, 'enst-camille-hsmm');
});

test('a server that goes down fires server_offline once, and server_online on return', async () => {
  let down = false;
  const guard = (answer) => (call) => (down ? refused() : answer(call));
  const { gladys, tts, lines } = await setup({
    routes: {
      '/version': guard(() => text(ANSWERS.version)),
      '/voices': guard(() => text(ANSWERS.voices)),
      '/process': guard(() => wav(CLIPS.ouiFr)),
    },
  });
  down = true;
  const ack = await gladys.fake.ttsSynthesize('Alerte.', 'fr');
  assert.equal(ack.success, false);
  assert.match(ack.error, /cannot be reached.*ECONNREFUSED/);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.unreachable,
  });
  await tts.check();
  await gladys.fake.ttsSynthesize('Alerte 2.', 'fr');
  assert.deepEqual(triggers(gladys), ['server_offline']);
  assert.equal(lines.warn.filter((l) => l.includes('is unavailable')).length, 1);

  down = false;
  await tts.check();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.deepEqual(triggers(gladys), ['server_offline', 'server_online']);
  assert.ok(lines.info.includes('The MaryTTS server answers again'));
});

test('a synthesis that works again after an outage calls the server back', async () => {
  let down = true;
  const { gladys } = await setup({
    routes: {
      '/version': () => (down ? refused() : text(ANSWERS.version)),
      '/voices': () => (down ? refused() : text(ANSWERS.voices)),
    },
  });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  down = false;
  assert.equal((await gladys.fake.ttsSynthesize('Bonjour.', 'fr')).success, true);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.deepEqual(triggers(gladys), ['server_offline', 'server_online']);
});

test('something else at the address is said so', async () => {
  const notFound = await setup({ routes: { '/version': () => new Response('', { status: 404 }) } });
  assert.deepEqual(notFound.gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.not_found,
  });
  const other = await setup({ routes: { '/version': () => text('It works!') } });
  assert.deepEqual(other.gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.invalid_response,
  });
});

test('a server error on one synthesis fails it, the status stays green', async () => {
  const { gladys } = await setup({ routes: { '/process': () => html(ANSWERS.noPath, 500) } });
  const ack = await gladys.fake.ttsSynthesize('Bonjour.', 'fr');
  assert.equal(ack.success, false);
  assert.match(
    ack.error,
    /^The MaryTTS server is failing.*\[\/process: HTTP 500: Processing failed\.\]$/,
  );
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('a synthesis that runs out of time does not call the server offline', async () => {
  const { gladys } = await setup({
    routes: {
      '/process': () => {
        throw new DOMException('The operation timed out.', 'TimeoutError');
      },
    },
  });
  const ack = await gladys.fake.ttsSynthesize('Un très long texte.', 'fr');
  assert.equal(ack.success, false);
  assert.match(ack.error, /keep announcements short/);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('a clip over 5 MB is resampled, and still accepted by the SDK', async () => {
  // 60 s of sound at 48 kHz: 5.76 MB.
  const header = Buffer.from(CLIPS.yesEn.subarray(0, 44));
  header.writeUInt32LE(48000 * 2 * 60, 40);
  const long = Buffer.concat([header, Buffer.alloc(48000 * 2 * 60)]);
  const { gladys } = await setup({ routes: { '/process': () => wav(long) } });
  const ack = await gladys.fake.ttsSynthesize('Long.', 'en');
  assert.equal(ack.success, true);
  const { audio } = decoded(ack);
  assert.ok(audio.length <= MAX_CLIP_BYTES);
  assert.equal(audio.readUInt32LE(24), 24000);
});

test('a text with nothing to say fails without a request', async () => {
  const { gladys, fetch } = await setup();
  const ack = await gladys.fake.ttsSynthesize(' *** ', 'fr');
  assert.equal(ack.success, false);
  assert.match(ack.error, /nothing to say/);
  assert.equal(fetch.speech().length, 0);
});

test('a normal synthesis writes nothing at info level, and never the text', async () => {
  const { gladys, tts, lines } = await setup();
  const before = lines.info.length;
  await gladys.fake.ttsSynthesize('Code du portail 1234.', 'fr');
  await gladys.fake.ttsSynthesize('Code du portail 1234.', 'fr');
  await tts.check();
  assert.equal(lines.info.length, before);
  assert.equal(lines.warn.length, 0);
  assert.doesNotMatch(Object.values(lines).flat().join('\n'), /portail/);
});

test('"Test the voice" really asks the server, in the language chosen', async () => {
  let clock = 0;
  const { gladys, fetch } = await setup({
    config: { base_url: BASE, voice_es: 'upmc-jessica-hsmm' },
    now: () => clock,
    routes: {
      '/process': () => {
        clock += 1500;
        return wav(CLIPS.ouiFr);
      },
    },
  });
  const ack = await gladys.fake.action('test_voice', { language: 'es' });
  assert.equal(ack.success, true);
  assert.match(
    ack.data.message.fr,
    /en espagnol avec la voix « upmc-jessica-hsmm » : 0,6 s de son en 1,5 s/,
  );
  assert.match(ack.data.message.en, /in Spanish with the voice "upmc-jessica-hsmm"/);
  assert.equal(
    fetch.speech().at(-1).form.INPUT_TEXT,
    'Hola, soy Gladys. La puerta del garaje está abierta.',
  );
  // Without a language: French. A second press asks again.
  const fr = await gladys.fake.action('test_voice', {});
  assert.match(fr.data.message.fr, /en français avec la voix « upmc-pierre-hsmm »/);
  await gladys.fake.action('test_voice');
  assert.equal(fetch.speech().length, 3);
});

test('"Test the voice" fails in red, in four languages, when the server is down', async () => {
  const { gladys } = await setup({ routes: { '/process': refused } });
  const ack = await gladys.fake.action('test_voice', { language: 'fr' });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /^Le serveur MaryTTS est injoignable.*ECONNREFUSED/);
  assert.match(ack.error.de, /nicht erreichbar/);
});

test('"Show the voices" reads the server: one language, or all of them', async () => {
  const { gladys, fetch } = await setup();
  const fr = await gladys.fake.action('list_voices', { language: 'fr' });
  assert.equal(fr.success, true);
  assert.match(
    fr.data.message.fr,
    /^Voix en français : upmc-pierre-hsmm \(fr, male\), upmc-jessica-hsmm \(fr, female\), enst-dennys-hsmm/,
  );
  const es = await gladys.fake.action('list_voices', { language: 'es' });
  assert.match(es.data.message.es, /^Voces en español: ninguna\./);
  const all = await gladys.fake.action('list_voices', {});
  assert.match(
    all.data.message.en,
    /^French: upmc-pierre-hsmm, .*Spanish: none\. Other languages: sv, it, tr, te, ru\.$/,
  );
  assert.equal(fetch.calls.filter((call) => call.path === '/voices').length, 4);
});

test('"Show the voices" fails in red when the server is down', async () => {
  const { gladys } = await setup({ routes: { '/voices': refused } });
  const ack = await gladys.fake.action('list_voices', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /cannot be reached/);
});

test('"Check the server" gives the version and the voices per language, and the status', async () => {
  let down = true;
  const { gladys } = await setup({
    routes: { '/version': () => (down ? refused() : text(ANSWERS.version)) },
  });
  const failed = await gladys.fake.action('check_server');
  assert.equal(failed.success, false);
  assert.match(failed.error.fr, /injoignable/);
  down = false;
  const ack = await gladys.fake.action('check_server');
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.fr,
    'Le serveur MaryTTS 5.2 répond. 19 voix, dont : français 4, anglais 7, allemand 3, espagnol 0.',
  );
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.deepEqual(triggers(gladys), ['server_offline', 'server_online']);
});

test('a request arriving before the configuration is read waits for it', async () => {
  const gladys = createFakeGladys({ config: { base_url: BASE, voice_fr: 'enst-dennys-hsmm' } });
  const fetch = fakeServer();
  const tts = new MaryTts(gladys, {
    client: new MaryTtsClient({ fetch }),
    logger: recordingLogger().logger,
    timers: false,
  });
  const clip = await tts.handleSynthesize('Salut.', 'fr');
  assert.match(clip, /^audio\/wav;base64,/);
  assert.equal(fetch.speech().at(-1).form.VOICE, 'enst-dennys-hsmm');
});

test('a check that runs out of time says so, without the advice about long texts', async () => {
  const { gladys } = await setup({
    routes: {
      '/version': () => {
        throw new DOMException('The operation timed out.', 'TimeoutError');
      },
    },
  });
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.health_timeout,
  });
});

test('a status Gladys did not take is published again at the next check', async () => {
  const { gladys, tts } = await setup();
  let fail = true;
  const published = [];
  gladys.setConnectionStatus = async (connected) => {
    if (fail) {
      throw new Error('HTTP 500');
    }
    published.push(connected);
  };
  tts.status = null;
  await tts.check();
  fail = false;
  await tts.check();
  assert.deepEqual(published, [true]);
});

test('the clips kept in memory stay under 20 MB', async () => {
  const header = Buffer.from(CLIPS.yesEn.subarray(0, 44));
  header.writeUInt32LE(48000 * 2 * 45, 40);
  const big = Buffer.concat([header, Buffer.alloc(48000 * 2 * 45)]);
  const { gladys, tts } = await setup({ routes: { '/process': () => wav(big) } });
  for (let i = 0; i < 6; i += 1) {
    assert.equal((await gladys.fake.ttsSynthesize(`Text ${i}.`, 'en')).success, true);
  }
  const bytes = [...tts.cache.values()].reduce((sum, clip) => sum + clip.audio.length, 0);
  assert.ok(bytes <= 20_000_000, `${bytes} bytes`);
  assert.equal(tts.cache.size, 4);
});

test('"Show the voices" names the field of the language, with the right article', async () => {
  const { gladys } = await setup();
  const en = await gladys.fake.action('list_voices', { language: 'en' });
  assert.match(en.data.message.fr, /« Voix pour l'anglais »\.$/);
  assert.match(en.data.message.de, /„Stimme für Englisch“\.$/);
  assert.match(en.data.message.es, /«Voz para el inglés»\.$/);
  const fr = await gladys.fake.action('list_voices', { language: 'fr' });
  assert.match(fr.data.message.fr, /« Voix pour le français »\.$/);
});

test('a voice list read before a synthesis leaves the synthesis the rest of 26 s', async () => {
  let clock = 0;
  const { gladys, fetch, tts } = await setup({ now: () => clock });
  tts.voices = null;
  fetch.calls.length = 0;
  const seen = [];
  const original = tts.client.request.bind(tts.client);
  tts.client.request = (baseUrl, path, options) => {
    seen.push([path, options.timeoutMs]);
    if (path === '/voices') {
      clock += 4000;
    }
    return original(baseUrl, path, options);
  };
  assert.equal((await gladys.fake.ttsSynthesize('Bonjour.', 'fr')).success, true);
  assert.deepEqual(seen, [
    ['/voices', 5000],
    ['/process', 22000],
  ]);
});

test('one slow check is no outage, two in a row are', async () => {
  let slow = false;
  const { gladys, tts } = await setup({
    routes: {
      '/version': () => {
        if (slow) {
          throw new DOMException('The operation timed out.', 'TimeoutError');
        }
        return text(ANSWERS.version);
      },
    },
  });
  slow = true;
  await tts.check();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.deepEqual(gladys.fake.sceneEvents, []);
  await tts.check();
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.health_timeout,
  });
  assert.deepEqual(triggers(gladys), ['server_offline']);
});

test('the status is published again at each (re)connection', async () => {
  const { gladys, tts } = await setup();
  const published = [];
  gladys.setConnectionStatus = async (connected) => published.push(connected);
  await tts.applyConfig(gladys.config);
  assert.deepEqual(published, [true]);
});
