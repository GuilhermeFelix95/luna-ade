<script lang="ts">
  import { Clipboard } from '@wailsio/runtime';
  import { formatDuration, stamp } from '../turns.ts';
  import Icon from './Icon.svelte';

  // Time of a message, optional turn duration, and the button that copies it.
  let {
    at,
    text,
    durationSec,
    end = false,
  }: { at: number; text: string; durationSec?: number; end?: boolean } = $props();
  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(timer));

  async function copy() {
    try {
      await Clipboard.SetText(text);
    } catch {
      return; // the icon stays: nothing was copied
    }
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 1500);
  }
</script>

<div class={['meta', { end }]}>
  <span>{stamp(at)}</span>
  {#if durationSec && durationSec > 0}
    <span aria-hidden="true">·</span>
    <span class="duration">{formatDuration(durationSec)}</span>
  {/if}
  <button
    type="button"
    class="copy-btn"
    aria-label="Copiar"
    title={copied ? 'Copiado' : 'Copiar'}
    onclick={copy}
  >
    <Icon name={copied ? 'check' : 'copy'} />
  </button>
</div>

<style>
  .meta {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-top: 4px;
    font-size: 11px;
    color: var(--muted);
  }
  .end {
    justify-content: flex-end;
  }
  .duration {
    font-variant-numeric: tabular-nums;
  }
  .copy-btn {
    min-height: 22px;
    padding: 3px 5px;
    color: inherit;
    background: none;
    border-radius: 6px;
  }
  .copy-btn:hover {
    color: var(--text);
    background: var(--raise);
  }
  .copy-btn :global(svg) {
    width: 13px;
    height: 13px;
  }
</style>
