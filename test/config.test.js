import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  localeLanguage,
  normalizeBaseUrl,
  normalizeConfig,
  pickVoice,
  requestLanguage,
} from '../src/config.js';
import { parseVoices } from '../src/client.js';
import { ANSWERS } from './helpers/fakeServer.js';

const VOICES = parseVoices(ANSWERS.voices);

test('the server address gets a scheme when missing, and loses its trailing slash and endpoint', () => {
  assert.equal(normalizeBaseUrl('192.0.2.10:59125'), 'http://192.0.2.10:59125');
  assert.equal(normalizeBaseUrl(' http://192.0.2.10:59125/ '), 'http://192.0.2.10:59125');
  assert.equal(normalizeBaseUrl('http://192.0.2.10:59125/process'), 'http://192.0.2.10:59125');
  assert.equal(normalizeBaseUrl('https://tts.example/mary/'), 'https://tts.example/mary');
});

test('an empty, invalid or credential-bearing address is no address', () => {
  assert.equal(normalizeBaseUrl(''), null);
  assert.equal(normalizeBaseUrl(undefined), null);
  assert.equal(normalizeBaseUrl('ftp://192.0.2.10'), null);
  assert.equal(normalizeBaseUrl('http://user:pass@192.0.2.10:59125'), null);
  assert.equal(normalizeBaseUrl('http://[::1'), null);
});

test('defaults: no server, automatic voices, normal speed, no effect', () => {
  const settings = normalizeConfig(DEFAULT_CONFIG);
  assert.deepEqual(settings, {
    baseUrl: null,
    invalid: false,
    voices: { fr: '', en: '', de: '', es: '' },
    speed: 'normal',
    effect: 'none',
  });
  assert.equal(normalizeConfig(null).baseUrl, null);
  assert.equal(normalizeConfig({ base_url: 'ftp://x' }).invalid, true);
  const odd = normalizeConfig({ speed: 'warp', effect: 'toString' });
  assert.deepEqual([odd.speed, odd.effect], ['normal', 'none']);
});

test('the language of a request is one of the four of Gladys, French otherwise', () => {
  assert.equal(requestLanguage('en'), 'en');
  assert.equal(requestLanguage('de-DE'), 'de');
  assert.equal(requestLanguage('ES_es'), 'es');
  assert.equal(requestLanguage('it'), 'fr');
  assert.equal(requestLanguage(null), 'fr');
  assert.equal(localeLanguage('en_US'), 'en');
});

test('the voice of a language: the one set, else the first of the server in it', () => {
  const settings = normalizeConfig({ voice_en: ' CMU-SLT-HSMM ', voice_de: 'nobody' });
  assert.deepEqual(pickVoice(settings, 'en', VOICES), {
    name: 'cmu-slt-hsmm',
    locale: 'en_US',
    gender: 'female',
  });
  assert.equal(pickVoice(settings, 'fr', VOICES).name, 'upmc-pierre-hsmm');
  assert.deepEqual(pickVoice(settings, 'de', VOICES), { missing: 'unknown_voice', name: 'nobody' });
  // MaryTTS has no Spanish voice: none unless one is set.
  assert.deepEqual(pickVoice(settings, 'es', VOICES), { missing: 'no_voice' });
  const set = normalizeConfig({ voice_es: 'upmc-jessica-hsmm' });
  assert.equal(pickVoice(set, 'es', VOICES).locale, 'fr');
});
