const TARGET_SAMPLE_RATE = 16000;

/**
 * Downsamples Float32 PCM audio from `inputSampleRate` to 16kHz mono 16-bit PCM WAV.
 */
export function encodeWav16kMono(samples: Float32Array, inputSampleRate: number): Uint8Array {
  const mono = downsample(samples, inputSampleRate, TARGET_SAMPLE_RATE);
  const dataLength = mono.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < mono.length; i++) {
    const s = Math.max(-1, Math.min(1, mono[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

function downsample(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate <= 0 || fromRate === toRate || samples.length === 0) return samples;
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    if (end <= start) {
      out[i] = samples[Math.min(start, samples.length - 1)] ?? 0;
      continue;
    }
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    out[i] = sum / (end - start);
  }
  return out;
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export interface AudioRecorder {
  stop: () => Promise<Uint8Array>;
  cancel: () => void;
}

/**
 * Starts microphone recording via Web Audio API and resolves a 16kHz mono WAV on stop().
 */
export async function startAudioRecorder(
  onLevel?: (level: number) => void,
): Promise<AudioRecorder> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microfone não disponível neste ambiente.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  const processor = ctx.createScriptProcessor(4096, 1, 1);

  const chunks: Float32Array[] = [];
  let totalSamples = 0;
  let stopped = false;

  processor.onaudioprocess = (event) => {
    if (stopped) return;
    const input = event.inputBuffer.getChannelData(0);
    const copy = new Float32Array(input.length);
    copy.set(input);
    chunks.push(copy);
    totalSamples += copy.length;
  };

  source.connect(analyser);
  analyser.connect(processor);
  processor.connect(ctx.destination);

  let raf = 0;
  if (onLevel) {
    const freq = new Uint8Array(analyser.frequencyBinCount);
    const pump = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(freq);
      let peak = 0;
      for (let i = 0; i < freq.length; i++) {
        const v = Math.abs(freq[i] - 128) / 128;
        if (v > peak) peak = v;
      }
      onLevel(Math.min(1, peak * 2.2));
      raf = requestAnimationFrame(pump);
    };
    raf = requestAnimationFrame(pump);
  }

  const teardown = () => {
    if (stopped) return;
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    processor.onaudioprocess = null;
    try {
      source.disconnect();
      analyser.disconnect();
      processor.disconnect();
    } catch {
      // ignore disconnect errors during teardown
    }
    for (const track of stream.getTracks()) track.stop();
    void ctx.close().catch(() => {});
  };

  return {
    async stop() {
      const sampleRate = ctx.sampleRate || 48000;
      teardown();
      const merged = new Float32Array(totalSamples);
      let offset = 0;
      for (const part of chunks) {
        merged.set(part, offset);
        offset += part.length;
      }
      return encodeWav16kMono(merged, sampleRate);
    },
    cancel() {
      teardown();
    },
  };
}
