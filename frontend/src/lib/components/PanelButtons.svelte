<script lang="ts">
  import { plugins } from '../plugins/plugins.svelte.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  // Opens the right panel on one of its tabs. tab is the one on screen, if any.
  let {
    tab,
    shell = false,
    diff = false,
    ontoggle,
  }: {
    tab: string;
    shell?: boolean;
    diff?: boolean;
    ontoggle: (tab: string) => void;
  } = $props();

  const buttons = $derived([
    ...(shell ? [{ key: 'term', name: texts.terminal, icon: 'terminal' as const }] : []),
    { key: 'files', name: texts.filesTab, icon: 'folder' as const },
    { key: 'visuals', name: 'Visuals', icon: 'visuals' as const },
    { key: 'worktrees', name: texts.worktreesTab, icon: 'branch' as const },
    ...(diff ? [{ key: 'diff', name: texts.changes, icon: 'diff' as const }] : []),
  ]);
</script>

{#each buttons as button (button.key)}
  <button
    class={['quiet', 'icon', { on: tab === button.key }]}
    aria-pressed={tab === button.key}
    aria-label={button.name}
    title={button.name}
    onclick={() => ontoggle(button.key)}
  >
    <Icon name={button.icon} />
  </button>
{/each}
{#each plugins.panels as panel (panel.key)}
  <button
    class={['quiet', 'icon', { on: tab === panel.key }]}
    aria-pressed={tab === panel.key}
    aria-label={panel.title}
    title={panel.title}
    onclick={() => ontoggle(panel.key)}
  >
    <b>{panel.title.trim().charAt(0).toUpperCase()}</b>
  </button>
{/each}

<style>
  .on {
    color: var(--accent);
    background: var(--raise);
  }
</style>
