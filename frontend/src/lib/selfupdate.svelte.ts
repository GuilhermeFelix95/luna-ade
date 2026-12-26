import { Events } from '@wailsio/runtime';
import { Self } from '../../bindings/luna/internal/app';
import { failure, markVersionSeen, shouldShowWhatsNew } from './selfupdate.ts';

type Step = 'idle' | 'checking' | 'current' | 'found' | 'downloading' | 'ready' | 'failed';

// Shared by the notice card and the line in the settings.
export const luna = $state({
  version: '', // empty: built from the code
  dev: false, // known once the build answered
  manual: false,
  latest: '',
  notes: '',
  notesVersion: '',
  step: 'idle' as Step,
  written: 0,
  total: 0,
  error: '',
  notice: false, // the card is on screen
  whatsNewOpen: false,
  whatsNewLoading: false,
  whatsNewVersion: '',
  whatsNewNotes: '',
});

// Looked for once when Luna opens: a failure then says nothing.
export async function startUpdates() {
  const build = await Self.Build();
  luna.version = build.version;
  luna.dev = !build.version;
  luna.manual = build.manual;
  if (!build.version) return;
  if (shouldShowWhatsNew(build.version)) {
    void checkWhatsNew(build.version);
  }
  await checkUpdates();
  if (luna.step === 'found') luna.notice = true;
  else luna.step = 'idle';
}

async function checkWhatsNew(version: string) {
  try {
    const text = (await Self.Notes(version))?.trim() ?? '';
    if (!text) return;
    luna.whatsNewVersion = version;
    luna.whatsNewNotes = text;
    luna.whatsNewOpen = true;
    markVersionSeen(version);
  } catch {
    // Offline or GitHub unavailable: do not open now, retry on next launch.
  }
}

export async function openWhatsNew(version = luna.version) {
  if (!version) return;
  luna.whatsNewVersion = version;
  luna.whatsNewOpen = true;
  if (luna.notesVersion === version && luna.notes) {
    luna.whatsNewNotes = luna.notes;
    luna.whatsNewLoading = false;
    return;
  }
  luna.whatsNewNotes = '';
  luna.whatsNewLoading = true;
  try {
    const text = (await Self.Notes(version))?.trim() ?? '';
    if (luna.whatsNewVersion === version) {
      luna.whatsNewNotes = text;
    }
  } catch {
    if (luna.whatsNewVersion === version) {
      luna.whatsNewNotes = '';
    }
  } finally {
    if (luna.whatsNewVersion === version) {
      luna.whatsNewLoading = false;
    }
  }
}

export function closeWhatsNew() {
  luna.whatsNewOpen = false;
}

export async function loadNotes(version: string) {
  if (!version || (luna.notesVersion === version && luna.notes)) return;
  luna.notesVersion = version;
  luna.notes = '';
  try {
    const text = await Self.Notes(version);
    if (luna.notesVersion === version) luna.notes = text;
  } catch {
    if (luna.notesVersion === version) luna.notes = '';
  }
}

export async function checkUpdates() {
  if (luna.step === 'downloading' || luna.step === 'ready') return;
  luna.step = 'checking';
  luna.error = '';
  try {
    luna.latest = await Self.Check();
    if (luna.latest) {
      luna.step = 'found';
      void loadNotes(luna.latest);
    } else {
      luna.step = 'current';
    }
  } catch (error) {
    luna.error = failure(error);
    luna.step = 'failed';
  }
}

export async function downloadUpdate() {
  luna.step = 'downloading';
  luna.notice = true;
  luna.written = 0;
  luna.total = 0;
  const off = Events.On('wails:updater:download-progress', ({ data }) => {
    luna.written = data.written;
    luna.total = data.total;
  });
  try {
    await Self.Download();
    luna.step = 'ready';
  } catch (error) {
    luna.error = failure(error);
    // Cancelled by the person: back to the offer, nothing to report.
    luna.step = luna.error === 'Download cancelado' ? 'found' : 'failed';
  } finally {
    off();
  }
}

export async function restartLuna() {
  luna.error = '';
  try {
    await Self.Restart();
  } catch (error) {
    luna.error = failure(error);
  }
}
