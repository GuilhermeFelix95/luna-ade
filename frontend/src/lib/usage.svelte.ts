import { Usage } from '../../bindings/luna/internal/app';
import type { Usage as Report } from '../../bindings/luna/internal/core';
import { keepUsage } from './view.ts';

// Asked when Luna opens, so the dialog is complete when it shows. It is asked
// again behind it, and what is on screen only changes once every CLI answered.
export const usage = $state({
  programs: null as string[] | null, // null until the first answers
  reports: {} as Record<string, Report>,
  loading: false,
  error: null as unknown,
});

const failed: Report = { plan: '', windows: [], tokens: null, error: 'failed' };

export async function loadUsage() {
  if (usage.loading) return;
  usage.loading = true;
  usage.error = null;
  try {
    const programs = (await Usage.Programs()) ?? [];
    const found = await Promise.all(programs.map((p) => Usage.Get(p).catch((): Report => failed)));
    programs.forEach((p, i) => (usage.reports[p] = keepUsage(usage.reports[p], found[i])));
    usage.programs = programs;
  } catch (error) {
    usage.error = error;
    usage.programs ??= [];
  } finally {
    usage.loading = false;
  }
}
