<script lang="ts">
  import type { Item } from '../../../bindings/luna/internal/core';
  import { parts } from '../attachments.ts';
  import Icon from './Icon.svelte';
  import Markdown from './Markdown.svelte';
  import Shot from './Shot.svelte';

  // What the user sent, with each attachment where it was put.
  let { item, sessionId }: { item: Item; sessionId: string } = $props();
</script>

<div class="user">
  {#if item.files?.length}
    {#each parts(item.text ?? '', item.files) as part, i (i)}
      {#if 'text' in part}
        <Markdown text={part.text} plain />
      {:else if part.file.image}
        <Shot name={`${sessionId}/${part.file.id}`} look="inline" />
      {:else}
        <span class="file"><Icon name="file" />{part.file.name}</span>
      {/if}
    {/each}
  {:else}
    <Markdown text={item.text ?? ''} plain />
  {/if}
</div>

<style>
  .user {
    width: fit-content;
    max-width: min(85%, 64ch);
    margin-left: auto;
    padding: 9px 14px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  .file {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 8px;
    font-size: 12px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .file :global(svg) {
    width: 13px;
    height: 13px;
  }
</style>
