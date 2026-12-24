<script lang="ts">
  import { splitNames } from '../files.ts';
  import { getFileLinks } from '../filelinks.ts';
  import FileName from './FileName.svelte';

  // Plain text in which the names of existing files are clickable.
  let { text }: { text: string } = $props();

  const links = getFileLinks();
  const parts = $derived(links?.mentions ? splitNames(text) : [text]);
</script>

{#each parts as part, i (i)}
  {const path = $derived(i % 2 ? links?.find(part) : undefined)}
  {#if path}<FileName {path} name={part} />{:else}{part}{/if}
{/each}
