<script lang="ts">
  import { onMount } from 'svelte';
  import type { Panel } from '../plugins/api.ts';
  import { texts } from '../texts.ts';

  // Remade for each panel and session: what the plugin draws does not outlive it.
  let { panel }: { panel: Panel & { plugin: string } } = $props();

  let element: HTMLDivElement;
  let failure = $state('');

  // onMount does not follow what the plugin reads: a render is not run again.
  onMount(() => {
    let cleanup: void | (() => void);
    let gone = false;
    const fail = (error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      failure = texts.panelFailed(panel.plugin, reason);
    };
    const undo = () => {
      try {
        cleanup?.();
      } catch (error) {
        fail(error);
      }
    };
    void (async () => {
      try {
        cleanup = await panel.render(element);
        if (gone) undo(); // left the screen while it was drawing
      } catch (error) {
        fail(error);
      }
    })();
    return () => {
      gone = true;
      undo();
    };
  });
</script>

<div class="panel">
  {#if failure}<p class="failure" role="alert">{failure}</p>{/if}
  <div bind:this={element} hidden={!!failure}></div>
</div>

<style>
  .panel {
    flex: 1;
    min-height: 0;
    margin: 6px 0 8px;
    padding: 14px;
    overflow: auto;
    overflow-wrap: anywhere;
    background: var(--surface);
    border-radius: 12px;
  }
  .failure {
    color: var(--error);
  }
</style>
