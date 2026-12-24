<script lang="ts">
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  // The name of a new or renamed item, typed in the tree itself.
  let {
    value,
    dir,
    depth,
    error,
    onsubmit,
    oncancel,
  }: {
    value: string;
    dir: boolean;
    depth: number;
    error: string;
    onsubmit: (name: string) => void;
    oncancel: () => void;
  } = $props();

  function focus(input: HTMLInputElement) {
    input.focus();
    const dot = input.value.lastIndexOf('.');
    input.setSelectionRange(0, dot > 0 ? dot : input.value.length);
  }

  function onkeydown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === 'Enter') onsubmit((event.currentTarget as HTMLInputElement).value.trim());
    if (event.key === 'Escape') oncancel();
  }
</script>

<div class="field" style:padding-left={`${8 + depth * 18}px`}>
  <Icon name={dir ? 'folder' : 'file'} />
  <input {value} aria-label={texts.itemName} {@attach focus} {onkeydown} onblur={oncancel} />
</div>
{#if error}<p role="alert" style:padding-left={`${30 + depth * 18}px`}>{error}</p>{/if}

<style>
  .field {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    padding-right: 4px;
  }
  .field :global(svg) {
    width: 14px;
    height: 14px;
    flex: none;
    color: var(--muted);
  }
  input {
    flex: 1;
    min-width: 0;
    height: 24px;
    font: inherit;
    color: inherit;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 0 6px;
  }
  p {
    margin: 2px 0 4px;
    font-size: 12px;
    color: var(--error);
  }
</style>
