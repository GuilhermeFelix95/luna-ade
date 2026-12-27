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

/**
 * Computes root-mean-square energy of a PCM frame (0..1).
 */
export function frameRMS(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

export interface AudioRecorderOptions {
  /** Called on each animation frame with 5 normalized bar levels (0..1). */
  onBands?: (bands: number[]) => void;
  /** Called during recording whenever a speech chunk is ready for live transcription. */
  onChunk?: (wav: Uint8Array) => void;
}

export interface AudioRecorder {
  /** Stops recording and returns any remaining un-emitted speech as a WAV (or null if silent). */
  stop: () => Promise<Uint8Array | null>;
  cancel: () => void;
}

const SPEECH_RMS_THRESHOLD = 0.014;
const SILENCE_FLUSH_MS = 650;
const MIN_CHUNK_MS = 1200;
const MAX_CHUNK_MS = 5000;

/**
 * Starts microphone recording via Web Audio API with live frequency bands and
 * VAD-based chunking so long recordings stay tiny in memory and transcribe in real time.
 */
export async function startAudioRecorder(
  options: AudioRecorderOptions = {},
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
  const sampleRate = ctx.sampleRate || 48000;
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.72;
  const processor = ctx.createScriptProcessor(4096, 1, 1);

  // Keep strong references on the recorder closure so WebKitGTK never GCs active nodes.
  let chunks: Float32Array[] = [];
  let totalSamples = 0;
  let hasSpeech = false;
  let silenceMs = 0;
  let stopped = false;

  const flushChunk = (force: boolean): Uint8Array | null => {
    if (totalSamples === 0 || (!hasSpeech && !force)) {
      chunks = [];
      totalSamples = 0;
      hasSpeech = false;
      silenceMs = 0;
      return null;
    }
    const merged = new Float32Array(totalSamples);
    let offset = 0;
    for (const part of chunks) {
      merged.set(part, offset);
      offset += part.length;
    }
    chunks = [];
    totalSamples = 0;
    hasSpeech = false;
    silenceMs = 0;
    return encodeWav16kMono(merged, sampleRate);
  };

  processor.onaudioprocess = (event) => {
    if (stopped) return;
    const input = event.inputBuffer.getChannelData(0);
    const copy = new Float32Array(input.length);
    copy.set(input);

    const rms = frameRMS(copy);
    const frameMs = (copy.length / sampleRate) * 1000;

    if (rms >= SPEECH_RMS_THRESHOLD) {
      hasSpeech = true;
      silenceMs = 0;
    } else if (hasSpeech) {
      silenceMs += frameMs;
    }

    // Only retain leading silence up to ~400ms before speech starts so buffers stay compact.
    chunks.push(copy);
    totalSamples += copy.length;
    if (!hasSpeech && totalSamples > sampleRate * 0.4) {
      const dropped = chunks.shift();
      if (dropped) totalSamples -= dropped.length;
    }

    if (options.onChunk && hasSpeech) {
      const bufferedMs = (totalSamples / sampleRate) * 1000;
      const pauseFlush = bufferedMs >= MIN_CHUNK_MS && silenceMs >= SILENCE_FLUSH_MS;
      const maxFlush = bufferedMs >= MAX_CHUNK_MS;
      if (pauseFlush || maxFlush) {
        const wav = flushChunk(false);
        if (wav) options.onChunk(wav);
      }
    }
  };

  source.connect(analyser);
  analyser.connect(processor);
  processor.connect(ctx.destination);

  let raf = 0;
  if (options.onBands) {
    const freq = new Uint8Array(analyser.frequencyBinCount);
    const binRanges: [number, number][] = [
      [1, 3],
      [3, 6],
      [6, 10],
      [10, 16],
      [16, 26],
    ];
    const pump = () => {
      if (stopped) return;
      analyser.getByteFrequencyData(freq);
      const bands = binRanges.map(([start, end]) => {
        let sum = 0;
        const hi = Math.min(end, freq.length);
        for (let i = start; i < hi; i++) sum += freq[i];
        const avg = hi > start ? sum / (hi - start) : 0;
        return Math.min(1, avg / 180);
      });
      options.onBands?.(bands);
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
      const hadSpeech = hasSpeech && totalSamples >= sampleRate * 0.2;
      const wav = flushChunk(hadSpeech);
      teardown();
      return wav;
    },
    cancel() {
      chunks = [];
      totalSamples = 0;
      teardown();
    },
  };
}
