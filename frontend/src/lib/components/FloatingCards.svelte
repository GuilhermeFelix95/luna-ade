<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fly } from 'svelte/transition';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { stepsDone } from '../plan.ts';
  import { app, saveLayout, showPanel } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';
  import PlanCard from './PlanCard.svelte';

  // The changes and the plan of the session, floating at the right. Each one has
  // a pill in the header (App.svelte). The changes open only when asked; the plan
  // shows by itself and stays minimized once the user says so.
  let { session }: { session: Session } = $props();

  const files = $derived(app.changes[session.id] ?? []);
  const steps = $derived(app.plans[session.id] ?? []);
  const floatingPlan = $derived(app.floatingPlans[session.id]);
  const working = $derived(['starting', 'running'].includes(session.status));

  // Cards slide in from the edge they live on, and leave the same way.
  const slide = $derived({
    x: 32,
    duration: prefersReducedMotion.current ? 0 : 440,
    easing: cubicOut,
  });

  function minimizePlan() {
    app.hidePlan = true;
    saveLayout();
  }
</script>

<div class="floats">
  {#if floatingPlan && !floatingPlan.minimized}
    <div transition:fly={slide} class="float-plan-item">
      <PlanCard
        floating
        kind={floatingPlan.kind}
        ready={floatingPlan.ready}
        plan={floatingPlan.plan}
        stage={floatingPlan.stage}
        onminimize={() => {
          if (app.floatingPlans[session.id]) app.floatingPlans[session.id].minimized = true;
        }}
      />
    </div>
  {/if}
  {#if
    files.length &&
    (app.openChanges === session.id || (app.autoShowChanges && !app.dismissedChanges[session.id]))
  }
    <section transition:fly={slide} aria-label={texts.changes}>
      <header>
        <b>{texts.changes}</b>
        <small>{texts.fileCount(files.length)}</small>
        <button
          class="quiet icon"
          title={texts.minimize}
          aria-label={`${texts.minimize}: ${texts.changes}`}
          onclick={() => {
            app.openChanges = '';
            app.dismissedChanges[session.id] = true;
          }}
        >
          <Icon name="min" />
        </button>
      </header>
      <ul>
        {#each files as file (file.path)}
          <li title={file.path}>
            <Icon name="file" />
            <span class="name">{file.path}</span>
            {#if file.added}<span class="add">+{file.added}</span>{/if}
            {#if file.removed}<span class="del">−{file.removed}</span>{/if}
          </li>
        {/each}
      </ul>
      <button class="review" onclick={() => showPanel('diff')}>{texts.review}</button>
    </section>
  {/if}
  {#if steps.length && !app.hidePlan}
    <section transition:fly={slide} aria-label={texts.plan}>
      <header>
        <b>{texts.plan}</b>
        <small>{texts.stepCount(stepsDone(steps), steps.length)}</small>
        <button
          class="quiet icon"
          title={texts.minimize}
          aria-label={`${texts.minimize}: ${texts.plan}`}
          onclick={minimizePlan}
        >
          <Icon name="min" />
        </button>
      </header>
      <!-- Steps come from the agent: shown as text only. -->
      <ol aria-live="polite">
        {#each steps as step, i (i)}
          <li class={step.status}>
            <span class={['mark', step.status, { working }]} aria-hidden="true">
              {#if step.status === 'completed'}<Icon name="check" />{/if}
            </span>
            <span class="step">{step.content}</span>
            <span class="hidden">{texts.stepStatus[step.status] ?? step.status}</span>
          </li>
        {/each}
      </ol>
    </section>
  {/if}
</div>

<style>
  .floats {
    position: absolute;
    top: 58px;
    right: 14px;
    z-index: 4;
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 272px;
    max-height: calc(100% - 76px);
    overflow: auto;
    scrollbar-width: none;
  }
  section {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 7px;
    padding: 12px 14px;
    background: var(--raise);
    border-radius: 16px;
    box-shadow: 0 14px 34px -22px #000d;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
  }
  header b {
    flex: 1;
  }
  small {
    color: var(--muted);
    font-size: 12px;
  }
  header button {
    width: 24px;
    min-height: 24px;
  }
  ul,
  ol {
    display: grid;
    gap: 6px;
    max-height: 220px;
    overflow: auto;
    list-style: none;
  }
  li {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
    font-size: 12px;
  }
  ol li {
    align-items: flex-start;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .add {
    color: var(--add);
  }
  .del {
    color: var(--error);
  }
  .review {
    margin-top: 3px;
    font-size: 13px;
    background: var(--surface);
    border-radius: 10px;
  }
  .step {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .completed .step {
    color: var(--muted);
  }
  .in_progress .step {
    font-weight: 600;
  }
  .mark {
    display: grid;
    flex: none;
    place-items: center;
    width: 14px;
    height: 14px;
    margin-top: 2px;
    border: 1.5px dashed var(--muted);
    border-radius: 50%;
  }
  .mark.completed {
    color: var(--add);
    border: 0;
  }
  .mark.completed :global(svg) {
    width: 14px;
    height: 14px;
  }
  .mark.in_progress {
    border: 1.5px solid var(--accent);
    border-top-color: transparent;
  }
  .mark.in_progress.working {
    animation: spin 0.9s linear infinite;
  }
  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .mark.in_progress.working {
      animation: none;
    }
  }
</style>
