<script lang="ts">
  import Icon from './Icon.svelte';
  import Markdown from './Markdown.svelte';

  const PLAN_STEPS = ['Estruturando objetivo', 'Alinhando decisões', 'Definindo passos'];
  const QUESTION_STEPS = ['Analisando contexto', 'Montando opções'];

  let {
    kind = 'plan',
    ready = true,
    plan = '',
    stage = 0,
    floating = false,
    onminimize,
    onexpandchange,
  }: {
    kind?: 'plan' | 'question';
    ready?: boolean;
    plan?: string;
    stage?: number;
    floating?: boolean;
    onminimize?: () => void;
    onexpandchange?: (expanded: boolean) => void;
  } = $props();

  let expanded = $state(false);
  function toggleExpanded() {
    expanded = !expanded;
    onexpandchange?.(expanded);
  }
  const steps = $derived(kind === 'plan' ? PLAN_STEPS : QUESTION_STEPS);
  const clampedStage = $derived(Math.max(0, Math.min(stage, steps.length - 1)));
  const progress = $derived(ready ? 1 : (clampedStage + 0.55) / steps.length);
  const heading = $derived(
    ready ? 'Plano' : kind === 'plan' ? 'Montando plano' : 'Preparando perguntas',
  );
</script>

<section
  class={['plan-card', { ready, loading: !ready, expanded: ready && expanded, floating }]}
  aria-label={heading}
  aria-busy={!ready}
>
  <div class="progress-track" aria-hidden="true">
    <span class="progress-fill" style:transform="scaleX({progress})"></span>
  </div>

  {#if ready}
    <div class="plan-head-row">
      <button
        type="button"
        class="plan-head interactive"
        aria-expanded={expanded}
        onclick={toggleExpanded}
      >
        <span class="plan-title">
          <span class="badge-dot ready" aria-hidden="true"></span>
          <b>{heading}</b>
          <span class="pill">Pronto</span>
        </span>
        <span class="plan-action">
          {expanded ? 'Recolher' : 'Expandir'}
          <span class="chevron" aria-hidden="true"><Icon name="down" /></span>
        </span>
      </button>
      {#if floating && onminimize}
        <button
          type="button"
          class="min-btn"
          aria-label="Minimizar plano para o header"
          title="Minimizar para o header"
          onclick={onminimize}
        >
          —
        </button>
      {/if}
    </div>
  {:else}
    <div class="plan-head-row">
      <div class="plan-head" role="status" aria-live="polite">
        <span class="plan-title">
          <span class="badge-dot pulsing" aria-hidden="true"></span>
          <b>{heading}</b>
        </span>
        <span class="stage-count">{clampedStage + 1} / {steps.length}</span>
      </div>
      {#if floating && onminimize}
        <button
          type="button"
          class="min-btn"
          aria-label="Minimizar plano para o header"
          title="Minimizar para o header"
          onclick={onminimize}
        >
          —
        </button>
      {/if}
    </div>
  {/if}

  <div class={['collapse', { open: !ready }]}>
    <div class="collapse-inner">
      <ol class="live-steps" aria-hidden={ready}>
        {#each steps as label, i (label)}
          <li class={['step', { done: i < clampedStage, active: i === clampedStage }]}>
            <span class="step-mark" aria-hidden="true">
              {#if i < clampedStage}
                <Icon name="check" />
              {:else}
                <span class="step-dot"></span>
              {/if}
            </span>
            <span class="step-label">{label}</span>
          </li>
        {/each}
      </ol>
    </div>
  </div>

  {#if ready && plan}
    <div class={['collapse', { open: expanded }]}>
      <div class="collapse-inner">
        <div class="plan-body">
          <Markdown text={plan} />
        </div>
      </div>
    </div>
  {/if}
</section>

<style>
  .plan-card {
    position: relative;
    overflow: hidden;
    width: 100%;
    max-width: 72ch;
    margin-inline: auto;
    border-radius: 13px;
    background: color-mix(in srgb, var(--surface) 88%, var(--raise));
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--moon) 26%, var(--line)),
      0 6px 20px -14px rgba(0, 0, 0, 0.45);
    animation: plan-enter var(--motion-spring) backwards;
    transition:
      box-shadow var(--motion-base),
      background-color var(--motion-base);
  }
  .plan-card.ready:hover {
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--moon) 44%, var(--line)),
      0 8px 24px -14px rgba(0, 0, 0, 0.52);
  }
  .plan-card.floating {
    width: min(390px, calc(100vw - 48px));
    max-width: 100%;
    margin-inline: 0;
    background: color-mix(in srgb, var(--surface) 94%, var(--raise));
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--moon) 34%, var(--line)),
      0 18px 42px -12px rgba(0, 0, 0, 0.62);
  }
  .plan-card.floating .plan-body {
    max-height: 46vh;
    overflow-y: auto;
  }
  .plan-head-row {
    display: flex;
    align-items: center;
  }
  .plan-head-row .plan-head {
    flex: 1;
    min-width: 0;
  }
  .min-btn {
    flex: none;
    margin-right: 8px;
    padding: 4px 8px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: none;
    color: var(--muted);
    font: 600 12px/1 system-ui;
    cursor: pointer;
    transition:
      background-color var(--motion-fast),
      color var(--motion-fast),
      border-color var(--motion-fast);
  }
  .min-btn:hover {
    background: color-mix(in srgb, var(--text) 8%, transparent);
    border-color: var(--line);
    color: var(--text);
  }
  .progress-track {
    position: absolute;
    inset: 0 0 auto;
    height: 2px;
    background: color-mix(in srgb, var(--moon) 14%, transparent);
    transition: opacity var(--motion-base);
  }
  .plan-card.ready .progress-track {
    opacity: 0;
  }
  .progress-fill {
    display: block;
    width: 100%;
    height: 100%;
    transform-origin: left center;
    background: linear-gradient(90deg, var(--moon), var(--accent));
    transition: transform 420ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .plan-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    padding: 11px 14px;
    color: var(--text);
    background: none;
    border: 0;
    border-radius: 13px;
    font: inherit;
    text-align: left;
  }
  .plan-head.interactive {
    cursor: pointer;
  }
  .plan-title {
    display: inline-flex;
    align-items: center;
    gap: 9px;
  }
  .badge-dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--moon);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--moon) 20%, transparent);
  }
  .badge-dot.pulsing {
    animation: lunar-pulse 1.6s ease-in-out infinite;
  }
  .badge-dot.ready {
    background: var(--add);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--add) 18%, transparent);
    transition:
      background-color var(--motion-base),
      box-shadow var(--motion-base);
  }
  .pill {
    padding: 1px 7px;
    font-size: 11px;
    font-weight: 560;
    color: var(--add);
    background: color-mix(in srgb, var(--add) 14%, transparent);
    border-radius: 999px;
  }
  .stage-count {
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .plan-action {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12.5px;
    color: var(--muted);
    transition: color var(--motion-fast);
  }
  .plan-head.interactive:hover .plan-action {
    color: var(--text);
  }
  .chevron {
    display: inline-flex;
    transition: transform var(--motion-base);
  }
  .expanded .chevron {
    transform: rotate(180deg);
  }
  .collapse {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition:
      grid-template-rows var(--motion-base),
      opacity var(--motion-fast);
  }
  .collapse.open {
    grid-template-rows: 1fr;
    opacity: 1;
  }
  .collapse-inner {
    overflow: hidden;
    min-height: 0;
  }
  .live-steps {
    display: grid;
    gap: 7px;
    margin: 0;
    padding: 2px 14px 13px;
    list-style: none;
  }
  .step {
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 12.5px;
    color: var(--muted);
    opacity: 0.48;
    transition:
      opacity var(--motion-base),
      color var(--motion-base),
      transform var(--motion-base);
  }
  .step.active {
    opacity: 1;
    color: var(--text);
    transform: translateX(2px);
  }
  .step.done {
    opacity: 0.82;
    color: var(--muted);
  }
  .step-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    flex: none;
  }
  .step-mark :global(svg) {
    width: 12px;
    height: 12px;
    color: var(--add);
  }
  .step-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--line);
    transition:
      background-color var(--motion-fast),
      transform var(--motion-fast);
  }
  .step.active .step-dot {
    background: var(--moon);
    transform: scale(1.25);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--moon) 22%, transparent);
  }
  .plan-body {
    padding: 12px 14px 14px;
    border-top: 1px solid var(--line);
  }
  @keyframes plan-enter {
    from {
      opacity: 0;
      transform: translateY(6px) scale(0.99);
    }
  }
  @keyframes lunar-pulse {
    0%,
    100% {
      opacity: 1;
      transform: scale(1);
    }
    50% {
      opacity: 0.5;
      transform: scale(0.86);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .badge-dot.pulsing,
    .plan-card {
      animation: none;
    }
    .collapse,
    .progress-fill {
      transition: none;
    }
  }
</style>
