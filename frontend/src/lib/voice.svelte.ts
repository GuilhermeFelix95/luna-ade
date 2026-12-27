import { Events } from '@wailsio/runtime';
import { Voice } from '../../bindings/luna/internal/app';
import type { VoiceStatus } from '../../bindings/luna/internal/services';

interface VoiceProgress {
  downloading: boolean;
  stage: string;
  progress: number;
  model: string;
  done: boolean;
  error: string;
}

export const voice = $state<{
  status: VoiceStatus | null;
  loaded: boolean;
}>({
  status: null,
  loaded: false,
});

let subscribed = false;

export async function refreshVoice(): Promise<VoiceStatus | null> {
  try {
    voice.status = await Voice.Status();
    voice.loaded = true;
    return voice.status;
  } catch {
    voice.loaded = true;
    return null;
  }
}

export function initVoice(): void {
  if (!subscribed) {
    subscribed = true;
    Events.On('voice.progress', (event) => {
      const progress = (event?.data ?? event) as VoiceProgress | undefined;
      if (!progress) return;
      if (voice.status) {
        voice.status = {
          ...voice.status,
          downloading: progress.downloading,
          stage: progress.stage,
          progress: progress.progress,
          error: progress.error,
          ready: progress.done ? true : progress.downloading ? false : voice.status.ready,
        };
      }
      if (progress.done || (!progress.downloading && progress.error)) {
        void refreshVoice();
      }
    });
  }
  void refreshVoice();
}
