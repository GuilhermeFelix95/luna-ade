<script lang="ts">
  import Markdown from './Markdown.svelte';

  let { plan }: { plan: string } = $props();
  let expanded = $state(false);
</script>

<section class="plan-card" aria-label="Plano">
  <div class="plan-head">
    <b>Plano</b>
    <button type="button" class="quiet" onclick={() => (expanded = !expanded)}>
      {expanded ? 'Recolher' : 'Expandir'}
    </button>
  </div>
  {#if expanded}
    <div class="plan-body">
      <Markdown text={plan} />
    </div>
  {/if}
</section>

<style>
  .plan-card {
    border-radius: 12px;
    padding: 12px 14px;
    background: var(--raise);
    box-shadow: inset 0 0 0 1px var(--line);
    animation: card-in var(--motion-spring);
  }
  .plan-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .plan-body {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
    animation: card-in var(--motion-base);
  }
</style>
