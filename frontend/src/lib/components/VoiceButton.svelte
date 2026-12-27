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
  let transcribing = $state(false);
  let level = $state(0);
  let recorder: AudioRecorder | null = null;

  const ready = $derived(!!voice.status?.ready);

  onDestroy(() => {
    recorder?.cancel();
    recorder = null;
  });

  async function toggle() {
    if (disabled || transcribing || !ready) return;

    if (!recording) {
      try {
        recorder = await startAudioRecorder((v) => {
          level = v;
        });
        recording = true;
      } catch (error) {
        onfail(errorText(error));
      }
      return;
    }

    const active = recorder;
    recorder = null;
    recording = false;
    level = 0;
    if (!active) return;

    transcribing = true;
    try {
      const wav = await active.stop();
      const text = await Voice.Transcribe(bytesToBase64(wav), hint);
      if (text.trim()) {
        ontranscript(text.trim());
      }
    } catch (error) {
      onfail(errorText(error));
    } finally {
      transcribing = false;
    }
  }

  const label = $derived(
    transcribing ? texts.voiceTranscribing : recording ? texts.voiceStop : texts.voiceStart,
  );
</script>

{#if ready}
  <button
    type="button"
    class={['quiet', 'icon', 'voice-btn', { recording, transcribing }]}
    style:--level={level.toFixed(2)}
    aria-label={label}
    aria-pressed={recording}
    title={label}
    disabled={disabled || transcribing}
    onclick={toggle}
  >
    <Icon name={recording ? 'stop' : 'mic'} />
  </button>
{/if}

<style>
  .voice-btn {
    position: relative;
  }
  .voice-btn.recording {
    color: var(--danger);
    background: color-mix(in srgb, var(--danger) 16%, transparent);
    box-shadow: 0 0 0 calc(2px + var(--level, 0) * 5px)
      color-mix(in srgb, var(--danger) 24%, transparent);
  }
  .voice-btn.transcribing {
    color: var(--accent);
    opacity: 0.75;
    animation: pulse 1s ease-in-out infinite;
  }
  @keyframes pulse {
    0%,
    100% {
      opacity: 0.45;
    }
    50% {
      opacity: 1;
    }
  }
</style>
