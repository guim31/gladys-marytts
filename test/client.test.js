import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MaryTtsClient, errorDetail, escapeXml, parseVoices } from '../src/client.js';
import { ANSWERS, CLIPS, fakeServer, html, text, wav } from './helpers/fakeServer.js';

const BASE = 'http://192.0.2.10:59125';
const PIERRE = { name: 'upmc-pierre-hsmm', locale: 'fr' };

test('a speech request is the form of /process, in plain text', async () => {
  const fetch = fakeServer();
  const clip = await new MaryTtsClient({ fetch }).speak(BASE, { text: 'Oui.', voice: PIERRE });
  assert.equal(clip.type, 'audio/wav');
  assert.equal(clip.sampleRate, 16000);
  assert.equal(clip.audio.readUInt32LE(40), clip.audio.length - 44);
  const [call] = fetch.calls;
  assert.equal(call.method, 'POST');
  assert.equal(call.url.href, `${BASE}/process`);
  assert.equal(call.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.deepEqual(call.form, {
    INPUT_TEXT: 'Oui.',
    INPUT_TYPE: 'TEXT',
    OUTPUT_TYPE: 'AUDIO',
    AUDIO: 'WAVE_FILE',
    LOCALE: 'fr',
    VOICE: 'upmc-pierre-hsmm',
  });
  assert.ok(call.signal instanceof AbortSignal);
});

test('a speed goes through SSML, with the text escaped; an effect through its two fields', async () => {
  const fetch = fakeServer();
  await new MaryTtsClient({ fetch }).speak(BASE, {
    text: 'Tom & Jerry <3',
    voice: { name: 'cmu-slt-hsmm', locale: 'en_US' },
    rate: '+20%',
    effect: { name: 'Robot', parameters: 'amount:100.0' },
  });
  const { form } = fetch.calls[0];
  assert.equal(form.INPUT_TYPE, 'SSML');
  assert.match(
    form.INPUT_TEXT,
    /xml:lang="en-US"><prosody rate="\+20%">Tom &amp; Jerry &lt;3<\/prosody>/,
  );
  assert.equal(form.effect_Robot_selected, 'on');
  assert.equal(form.effect_Robot_parameters, 'amount:100.0');
  assert.equal(escapeXml(`"'`), '&quot;&apos;');
});

test('the real errors of MaryTTS keep their first line, never the text nor the stack', async () => {
  const cases = [
    [
      html(ANSWERS.badVoice, 400),
      'unknown_voice',
      /HTTP 400: The value 'nope' of parameter 'VOICE' is not valid\.$/,
    ],
    [html(ANSWERS.noPath, 500), 'server', /HTTP 500: Processing failed\.$/],
    [html('<p>Bad thing</p>', 400), 'rejected', /HTTP 400: Bad thing$/],
    [new Response('', { status: 404 }), 'not_found', /HTTP 404$/],
  ];
  for (const [response, kind, message] of cases) {
    const fetch = fakeServer({ '/process': () => response });
    const err = await new MaryTtsClient({ fetch })
      .speak(BASE, { text: 'Secret 1234.', voice: PIERRE })
      .catch((e) => e);
    assert.equal(err.kind, kind);
    assert.match(err.message, message);
    assert.doesNotMatch(err.message, /Secret|java/);
  }
  assert.equal(errorDetail(Buffer.from('plain')), '');
});

test('a refused connection, a timeout and no address each have their kind', async () => {
  const refused = fakeServer({
    '/process': () => {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    },
  });
  const down = await new MaryTtsClient({ fetch: refused })
    .speak(BASE, { text: 'Oui.', voice: PIERRE })
    .catch((e) => e);
  assert.equal(down.kind, 'unreachable');
  assert.match(down.message, /ECONNREFUSED/);
  const slow = fakeServer({
    '/version': () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    },
  });
  const late = await new MaryTtsClient({ fetch: slow }).version(BASE).catch((e) => e);
  assert.equal(late.kind, 'timeout');
  const none = await new MaryTtsClient({ fetch: fakeServer() }).voices(null).catch((e) => e);
  assert.equal(none.kind, 'not_configured');
});

test('something else than a WAV is an invalid response', async () => {
  const fetch = fakeServer({ '/process': () => text('<html>hello</html>') });
  const err = await new MaryTtsClient({ fetch })
    .speak(BASE, { text: 'Oui.', voice: PIERRE })
    .catch((e) => e);
  assert.equal(err.kind, 'invalid_response');
});

test('/version proves MaryTTS, /voices lists the voices in the server order', async () => {
  const client = new MaryTtsClient({ fetch: fakeServer() });
  assert.equal(await client.version(BASE), '5.2');
  const voices = await client.voices(BASE);
  assert.equal(voices.length, 19);
  assert.deepEqual(voices[0], { name: 'upmc-pierre-hsmm', locale: 'fr', gender: 'male' });
  assert.deepEqual(parseVoices('\n a  de \n'), [{ name: 'a', locale: 'de', gender: '' }]);

  const other = new MaryTtsClient({
    fetch: fakeServer({ '/version': () => text('nginx'), '/voices': () => text('') }),
  });
  assert.equal((await other.version(BASE).catch((e) => e)).kind, 'invalid_response');
  assert.equal((await other.voices(BASE).catch((e) => e)).kind, 'invalid_response');
});

test('a WAV of 48 kHz keeps its rate', async () => {
  const fetch = fakeServer({ '/process': () => wav(CLIPS.yesEn) });
  const clip = await new MaryTtsClient({ fetch }).speak(BASE, {
    text: 'Yes.',
    voice: { name: 'cmu-slt-hsmm', locale: 'en_US' },
  });
  assert.equal(clip.sampleRate, 48000);
  assert.equal(clip.resampled, false);
});

test('characters XML forbids become spaces, in SSML as in plain text', async () => {
  const fetch = fakeServer();
  const client = new MaryTtsClient({ fetch });
  await client.speak(BASE, { text: 'A\u0000B\u000bC\ud800D 😀', voice: PIERRE, rate: '+20%' });
  assert.match(fetch.calls[0].form.INPUT_TEXT, />A B C D 😀<\/prosody>/);
  await client.speak(BASE, { text: 'A\u0001B', voice: PIERRE });
  assert.equal(fetch.calls[1].form.INPUT_TEXT, 'A B');
});
