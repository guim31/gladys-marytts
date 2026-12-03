import { test } from 'node:test';
import assert from 'node:assert/strict';
import { downsample, fitWav, readWav, writeWav } from '../src/wav.js';
import { CLIPS } from './helpers/fakeServer.js';

test('a WAV of MaryTTS is read as it is: 16-bit mono, 16 or 48 kHz', () => {
  const fr = readWav(CLIPS.ouiFr);
  assert.deepEqual([fr.sampleRate, fr.channels, fr.bitsPerSample], [16000, 1, 16]);
  assert.equal(fr.data.length, CLIPS.ouiFr.length - 44);
  assert.equal(readWav(CLIPS.yesEn).sampleRate, 48000);
  const clip = fitWav(CLIPS.ouiFr);
  assert.equal(clip.resampled, false);
  assert.deepEqual(clip.audio, CLIPS.ouiFr);
  assert.ok(clip.seconds > 0.3 && clip.seconds < 2, `${clip.seconds} s`);
});

test('bytes that are no WAV with sound give nothing', () => {
  assert.equal(readWav(Buffer.from('<html></html>')), null);
  assert.equal(readWav(CLIPS.ouiFr.subarray(0, 44)), null);
  assert.equal(fitWav(Buffer.alloc(3)), null);
});

test('an odd byte at the end of a cut answer is dropped', () => {
  const cut = CLIPS.ouiFr.subarray(0, 1001);
  assert.equal(readWav(cut).data.length, 1001 - 44 - 1);
});

test('a clip over the limit is resampled to the first rate that fits', () => {
  const limit = Math.ceil(CLIPS.yesEn.length * 0.4);
  const clip = fitWav(CLIPS.yesEn, limit);
  assert.equal(clip.resampled, true);
  assert.equal(clip.sampleRate, 16000);
  assert.ok(clip.audio.length <= limit);
  assert.equal(readWav(clip.audio).sampleRate, 16000);
  // Same duration.
  assert.ok(Math.abs(readWav(clip.audio).data.length / 32000 - clip.seconds) < 0.01);
  assert.throws(() => fitWav(CLIPS.yesEn, 1000), RangeError);
});

test('downsampling averages the samples it covers', () => {
  const data = Buffer.alloc(8);
  [100, 300, -200, -400].forEach((value, i) => data.writeInt16LE(value, i * 2));
  const half = downsample(data, 24000, 12000);
  assert.deepEqual([half.readInt16LE(0), half.readInt16LE(2)], [200, -300]);
  const wav = writeWav({
    format: 1,
    channels: 1,
    sampleRate: 12000,
    bitsPerSample: 16,
    data: half,
  });
  assert.equal(wav.length, 48);
});
