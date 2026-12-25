// Cute, soft synthesized chimes for Luna notifications using Web Audio API.
// Zero external audio files and works across Linux, Windows, and macOS.

export type SoundKind = 'done' | 'ask' | 'error' | 'exit' | string;

let audioCtx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === 'suspended') void audioCtx.resume();
  return audioCtx;
}

function tone(
  ctx: AudioContext,
  freq: number,
  start: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  // Soft bell-like envelope: quick gentle attack, smooth exponential tail.
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function playNoticeSound(kind: SoundKind = 'done') {
  const ctx = context();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;

  if (kind === 'ask') {
    // Gentle double-ping asking for attention.
    tone(ctx, 659.25, now, 0.16, 0.11, 'sine'); // E5
    tone(ctx, 880.0, now + 0.11, 0.24, 0.11, 'sine'); // A5
    return;
  }
  if (kind === 'error' || kind === 'exit') {
    // Soft muted descending duo.
    tone(ctx, 440.0, now, 0.18, 0.1, 'triangle'); // A4
    tone(ctx, 329.63, now + 0.12, 0.28, 0.09, 'sine'); // E4
    return;
  }
  // Happy Luna sparkle (C6 -> E6 -> G6 soft bell arpeggio).
  tone(ctx, 783.99, now, 0.22, 0.09, 'sine'); // G5
  tone(ctx, 1046.5, now + 0.075, 0.28, 0.1, 'sine'); // C6
  tone(ctx, 1318.51, now + 0.15, 0.42, 0.08, 'sine'); // E6
}
