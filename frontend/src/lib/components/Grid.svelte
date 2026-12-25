<script lang="ts">
  import { app } from '../state.svelte.ts';
  import type { Choice } from './NewSession.svelte';
  import Pane from './Pane.svelte';

  // Two side by side; three with a tall one at the left; four in two rows.
  let { oncreate }: { oncreate: (key: string, choice: Choice) => Promise<void> } = $props();
</script>

<div data-luna="grid" class={['grid', `of-${app.panes.length}`]}>
  {#each app.panes as key (key)}
    <Pane {key} {oncreate} />
  {/each}
</div>

<style>
  .grid {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: minmax(0, 1fr);
    gap: 8px;
    min-height: 0;
  }
  .of-3,
  .of-4 {
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }
  .of-3 > :global(:first-child) {
    grid-row: span 2;
  }
</style>
