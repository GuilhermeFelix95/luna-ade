<script lang="ts">
  import { onDestroy } from 'svelte';
  import { Voice } from '../../../bindings/luna/internal/app';
  import { bytesToBase64, startAudioRecorder, type AudioRecorder } from '../audio.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import { voice } from '../voice.svelte.ts';
  import Icon from './Icon.svelte';

  let {
    hint = '',
    disabled = false,
    ontranscript,
    onfail,
  }: {
    hint?: string;
    disabled?: boolean;
    ontranscript: (text: string) => void;
    onfail: (message: string) => void;
  } = $props();

  let recording = $state(false);
  let inFlight = $state(0);
  let bands = $state<number[]>([0.15, 0.25, 0.35, 0.25, 0.15]);
  let elapsedSec = $state(0);
  let buttonEl = $state<HTMLButtonElement>();

  let recorder: AudioRecorder | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let queue: Promise<void> = Promise.resolve();
  let spokenContext = '';
  let sessionToken = 0;

  const ready = $derived(!!voice.status?.ready);
  const transcribing = $derived(inFlight > 0);

  function clearTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  onDestroy(() => {
    sessionToken++;
    clearTimer();
    recorder?.cancel();
    recorder = null;
  });

  function formatElapsed(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function enqueueChunk(wav: Uint8Array, token: number) {
    inFlight++;
    const payload = bytesToBase64(wav);
    queue = queue
      .then(async () => {
        if (token !== sessionToken) return;
        const prompt = [hint.trim(), spokenContext.slice(-140)].filter(Boolean).join('. ');
        const text = (await Voice.Transcribe(payload, prompt)).trim();
        if (token !== sessionToken || !text) return;
        spokenContext = spokenContext ? `${spokenContext} ${text}` : text;
        ontranscript(text);
      })
      .catch((error) => {
        if (token === sessionToken) {
          onfail(errorText(error));
        }
      })
      .finally(() => {
        inFlight = Math.max(0, inFlight - 1);
      });
  }

  async function toggle() {
    if (disabled || !ready) return;

    if (!recording) {
      if (transcribing) return;
      const token = ++sessionToken;
      spokenContext = '';
      elapsedSec = 0;
      bands = [0.15, 0.25, 0.35, 0.25, 0.15];

      try {
        recorder = await startAudioRecorder({
          onBands: (next) => {
            bands = next;
          },
          onChunk: (wav) => {
            enqueueChunk(wav, token);
          },
        });
        recording = true;
        const startedAt = Date.now();
        clearTimer();
        timer = setInterval(() => {
          elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
        }, 250);
      } catch (error) {
        onfail(errorText(error));
      }
      return;
    }

    const active = recorder;
    const token = sessionToken;
    recorder = null;
    recording = false;
    clearTimer();
    bands = [0.15, 0.25, 0.35, 0.25, 0.15];
    if (!active) return;

    try {
      const tail = await active.stop();
      if (tail) {
        enqueueChunk(tail, token);
      }
    } catch (error) {
      onfail(errorText(error));
    }
  }

  const label = $derived(
    recording ? texts.voiceStop : transcribing ? texts.voiceTranscribing : texts.voiceStart,
  );

  function ownsShortcut(): boolean {
    if (!buttonEl || !buttonEl.offsetParent) return false;
    const active = document.activeElement;
    const scope = buttonEl.closest('[data-luna="composer"], [data-luna="new-session"], .box');
    if (scope && active && scope.contains(active)) return true;
    // Fallback: if no specific composer has focus, only the first visible VoiceButton handles it.
    const all = Array.from(document.querySelectorAll<HTMLButtonElement>('button.voice-btn')).filter(
      (el) => el.offsetParent !== null,
    );
    return all[0] === buttonEl;
  }

  function onWindowKeyDown(event: KeyboardEvent) {
    if (!ready || disabled) return;
    if (event.repeat) return;

    const isSpace = event.code === 'Space' || event.key === ' ';
    if (recording) {
      if (isSpace || event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        void toggle();
      }
      return;
    }

    if (isSpace && event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
      if (!ownsShortcut()) return;
      event.preventDefault();
      event.stopPropagation();
      void toggle();
    }
  }
</script>

<svelte:window onkeydowncapture={onWindowKeyDown} />

{#if ready}
  <button
    bind:this={buttonEl}
    type="button"
    class={['quiet', 'voice-btn', { icon: !recording, recording, transcribing }]}
    aria-label={label}
    aria-pressed={recording}
    title={label}
    disabled={disabled || (!recording && transcribing)}
    onclick={toggle}
  >
    {#if recording}
      <span class="rec-dot" aria-hidden="true"></span>
      <span class="eq" aria-hidden="true">
        {#each bands as level, idx (idx)}
          <span class="eq-bar" style:transform={`scaleY(${(0.2 + level * 0.8).toFixed(2)})`}></span>
        {/each}
      </span>
      <span class="rec-time">{formatElapsed(elapsedSec)}</span>
      <span class="rec-stop"><Icon name="stop" /></span>
    {:else}
      <Icon name="mic" />
    {/if}
  </button>
{/if}

<style>
  .voice-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    transition:
      background 160ms ease,
      color 160ms ease,
      box-shadow 160ms ease;
  }
  .voice-btn.recording {
    height: 30px;
    padding: 0 10px;
    border-radius: 999px;
    color: var(--danger);
    background: color-mix(in srgb, var(--danger) 14%, var(--raise));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--danger) 42%, transparent);
  }
  .voice-btn.recording:hover {
    background: color-mix(in srgb, var(--danger) 20%, var(--raise));
  }
  .rec-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--danger);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 25%, transparent);
    animation: rec-pulse 1.1s ease-in-out infinite;
  }
  .eq {
    display: inline-flex;
    align-items: center;
    gap: 2.5px;
    height: 14px;
  }
  .eq-bar {
    width: 2.5px;
    height: 14px;
    border-radius: 999px;
    background: currentColor;
    transform-origin: center;
    transition: transform 65ms linear;
  }
  .rec-time {
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
    color: var(--ink);
  }
  .rec-stop {
    display: inline-flex;
    align-items: center;
    opacity: 0.85;
  }
  .rec-stop :global(svg) {
    width: 14px;
    height: 14px;
  }
  .voice-btn.transcribing:not(.recording) {
    color: var(--accent);
    animation: rec-pulse 0.9s ease-in-out infinite;
  }
  @keyframes rec-pulse {
    0%,
    100% {
      opacity: 0.45;
    }
    50% {
      opacity: 1;
    }
  }
</style>
