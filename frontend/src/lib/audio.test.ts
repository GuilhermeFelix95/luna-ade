import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bytesToBase64, encodeWav16kMono, frameRMS } from './audio.ts';

describe('audio WAV encoding', () => {
  it('encodes 48kHz Float32 samples into a valid 16kHz mono 16-bit PCM WAV', () => {
    const input = new Float32Array(480);
    for (let i = 0; i < input.length; i++) {
      input[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
    }

    const wav = encodeWav16kMono(input, 48000);
    assert.equal(wav.byteLength, 44 + 160 * 2);

    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const ascii = (start: number, len: number) =>
      String.fromCharCode(...wav.subarray(start, start + len));
    assert.equal(ascii(0, 4), 'RIFF');
    assert.equal(ascii(8, 4), 'WAVE');
    assert.equal(ascii(12, 4), 'fmt ');
    assert.equal(view.getUint16(22, true), 1);
    assert.equal(view.getUint32(24, true), 16000);
    assert.equal(view.getUint16(34, true), 16);
    assert.equal(ascii(36, 4), 'data');
    assert.equal(view.getUint32(40, true), 320);

    const b64 = bytesToBase64(wav);
    assert.ok(b64.startsWith('UklGR'));
  });

  it('computes RMS energy for silence vs speech frames', () => {
    assert.equal(frameRMS(new Float32Array(128)), 0);
    const loud = new Float32Array(128).fill(0.5);
    assert.ok(Math.abs(frameRMS(loud) - 0.5) < 1e-6);
  });
});
