<script lang="ts">
  import { Clipboard } from '@wailsio/runtime';
  import { stamp } from '../turns.ts';
  import Icon from './Icon.svelte';

  // Time of a message and the button that copies it.
  let { at, text, end = false }: { at: number; text: string; end?: boolean } = $props();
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
  <button type="button" aria-label="Copiar" title={copied ? 'Copiado' : 'Copiar'} onclick={copy}>
    <Icon name={copied ? 'check' : 'copy'} />
  </button>
</div>

<style>
  .meta {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
    font-size: 11px;
    color: var(--muted);
  }
  .end {
    justify-content: flex-end;
  }
  button {
    padding: 4px;
    color: inherit;
    background: none;
  }
  button :global(svg) {
    width: 13px;
    height: 13px;
  }
</style>
