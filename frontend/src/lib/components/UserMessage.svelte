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
    max-width: min(82%, 56ch);
    margin-left: auto;
    padding: 10px 15px;
    background: color-mix(in srgb, var(--accent) 10%, var(--raise));
    border: 1px solid color-mix(in srgb, var(--accent) 20%, var(--line));
    border-radius: 16px 16px 4px 16px;
    box-shadow: 0 2px 10px -6px rgba(0, 0, 0, 0.35);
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
