<script lang="ts">
  import { untrack } from 'svelte';
  import type { Item } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';
  import type { Joined } from '../timeline.ts';
  import { formatDuration } from '../turns.ts';
  import MessageMeta from './MessageMeta.svelte';
  import Shot from './Shot.svelte';
  import TimelineStep from './TimelineStep.svelte';

  // A stretch of the agent's work: a card of fixed height that follows the
  // newest step, unless the user scrolls back. One line shows at a time.
  let {
    steps,
    folder,
    fresh,
    busy,
    lastSeq,
    last,
    endedAt = 0,
    now,
    footer,
  }: {
    steps: Joined<Item>[];
    folder: string;
    fresh: Set<number>;
    busy: boolean;
    lastSeq: number;
    last: boolean;
    endedAt?: number;
    now: number; // unix seconds, while the turn runs
    footer?: { at: number; text: string; durationSec?: number };
  } = $props();

  const enter = untrack(() => busy);
  const unfinished = $derived(
    steps.some((s) => s.item.status === 'pending' || s.item.status === 'in_progress'),
  );
  const running = $derived(busy && (last || unfinished));
  const failures = $derived(steps.filter((s) => s.item.status === 'failed').length);
  const total = $derived(steps.reduce((n, s) => n + s.count, 0));
  const duration = $derived.by(() => {
    const start = steps[0]?.item.at ?? 0;
    const end = endedAt || (steps.at(-1)?.item.at ?? 0);
    return !running && start && end > start ? formatDuration(end - start) : '';
  });
  const title = $derived(
    running ? texts.activity : unfinished ? texts.activityStopped : texts.activityDone,
  );
  const images = $derived(steps.flatMap((s) => s.item.images ?? []));

  let view = $state<HTMLDivElement>();
  let list = $state<HTMLUListElement>();
  let openSeq = $state<number | null>(null);
  let following = $state(true);
  let above = $state(false);
  let below = $state(false);
  let frame = 0;

  const rest = () => (view ? view.scrollHeight - view.clientHeight - view.scrollTop : 0);

  function measure() {
    if (!view) return;
    above = view.scrollTop > 2;
    below = rest() > 2;
  }

  // Eases towards the end and stops the loop once there.
  function glide(smooth: boolean) {
    cancelAnimationFrame(frame);
    if (!view || !following) return measure();
    const still = !smooth || matchMedia('(prefers-reduced-motion: reduce)').matches;
    let position = view.scrollTop;
    const tick = () => {
      if (!view || !following) return;
      const end = view.scrollHeight - view.clientHeight;
      position = still || end - position < 1 ? end : position + (end - position) * 0.11;
      view.scrollTop = position;
      measure();
      if (position < end) frame = requestAnimationFrame(tick);
    };
    tick();
  }

  $effect(() => {
    if (!list || !view) return;
    // A new row, a new line of thought or the card resizing moves the end.
    const observer = new ResizeObserver(() => glide(untrack(() => running)));
    observer.observe(list);
    observer.observe(view);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });

  function hold() {
    following = false;
    cancelAnimationFrame(frame);
  }

  function follow() {
    following = true;
    glide(true);
  }

  function onscroll() {
    measure();
    if (!following && openSeq === null && rest() < 4) following = true;
  }

  function onwheel(event: WheelEvent) {
    // The thread stays put while the card still has where to go.
    if (event.deltaY < 0 ? view!.scrollTop > 0 : rest() > 1) event.stopPropagation();
    if (event.deltaY < 0) hold();
  }

  function toggle(seq: number, row: HTMLElement | null) {
    openSeq = openSeq === seq ? null : seq;
    // Closing goes back to following the newest step.
    if (openSeq === null) return follow();
    hold();
    // After the card has grown, bring the whole detail into it.
    setTimeout(() => {
      if (!view || !row) return;
      const box = view.getBoundingClientRect();
      const { top, bottom } = row.getBoundingClientRect();
      const by = Math.min(Math.max(bottom - box.bottom + 6, 0), top - box.top - 6);
      view.scrollBy({ top: by, behavior: 'smooth' });
    }, 440);
  }
</script>

<div class="activity">
  <section
    class={['card', { running, enter, stopped: unfinished && !running }]}
    aria-label={texts.activity}
  >
    <header>
      <span class="orb" aria-hidden="true"></span>
      <b>{title}</b>
      <span class="meta">{texts.activitySteps(total)}{duration ? ` · ${duration}` : ''}</span>
      <span class="end">
        {#if failures}<span class="fails">{texts.failedActions(failures)}</span>{/if}
        {#if !following && below}
          <button type="button" class="follow" onclick={follow}>{texts.activityFollow}</button>
        {/if}
      </span>
    </header>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions -->
    <div
      class={['view', { above, below, big: openSeq !== null }]}
      bind:this={view}
      tabindex="0"
      {onscroll}
      {onwheel}
      onpointerdown={hold}
      onkeydown={hold}
    >
      <ul bind:this={list}>
        {#each steps as step (step.seqs[0])}
          {const item = $derived(step.item)}
          <TimelineStep
            {item}
            {folder}
            count={step.count}
            {now}
            busy={busy && running}
            writing={busy && item.type === 'thought' && item.seq === lastSeq}
            isFresh={fresh.has(item.seq)}
            open={openSeq === step.seqs[0]}
            ontoggle={(row) => toggle(step.seqs[0], row)}
          />
        {/each}
      </ul>
    </div>
  </section>
  {#if images.length}
    <div class="shots">
      {#each images as name (name)}<Shot {name} />{/each}
    </div>
  {/if}
  {#if footer}
    <MessageMeta at={footer.at} text={footer.text} durationSec={footer.durationSec} />
  {/if}
</div>

<style>
  .activity {
    flex: none;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .card {
    position: relative;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--surface);
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  .enter {
    animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1);
  }
  /* A light runs along the top edge while the agent works. */
  .running::before {
    content: '';
    position: absolute;
    top: 0;
    left: -40%;
    width: 40%;
    height: 1px;
    background: linear-gradient(90deg, transparent, var(--accent), transparent);
    animation: beam 2.4s cubic-bezier(0.45, 0, 0.55, 1) infinite;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 42px;
    padding: 0 14px;
    border-bottom: 1px solid var(--line);
    font-size: 13px;
    white-space: nowrap;
  }
  header b {
    font-weight: 550;
  }
  .meta {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .end {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-left: auto;
  }
  .fails {
    color: var(--error);
    font-size: 12px;
  }
  .orb {
    flex: none;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid var(--add);
    animation: pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  .stopped .orb {
    border-color: var(--muted);
  }
  .running .orb {
    border: none;
    background: conic-gradient(transparent 10%, var(--accent));
    -webkit-mask: radial-gradient(circle, transparent 4.5px, #000 5px);
    mask: radial-gradient(circle, transparent 4.5px, #000 5px);
    animation: spin 0.9s linear infinite;
  }
  /* One row, whatever is inside; opening a detail makes room for it. */
  .view {
    --above: 0px;
    --below: 0px;
    height: 52px;
    padding: 6px 8px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    scrollbar-color: var(--line) transparent;
    -webkit-mask-image: linear-gradient(
      transparent,
      #000 var(--above),
      #000 calc(100% - var(--below)),
      transparent
    );
    mask-image: linear-gradient(
      transparent,
      #000 var(--above),
      #000 calc(100% - var(--below)),
      transparent
    );
    transition: height 0.42s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .view:focus-visible {
    outline-offset: -2px;
  }
  /* A fade or a thread would only cover a single row. */
  .view:not(.big) :global(.step-row::before) {
    display: none;
  }
  .big {
    height: 264px;
    scrollbar-width: thin;
  }
  .big.above {
    --above: 34px;
  }
  .big.below {
    --below: 30px;
  }
  .follow {
    min-height: 0;
    padding: 2px 10px;
    border: 1px solid var(--line);
    border-radius: 20px;
    background: var(--raise);
    color: var(--text);
    font-size: 12px;
  }
  @keyframes card-in {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.985);
    }
  }
  @keyframes beam {
    to {
      left: 100%;
    }
  }
  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }
  @keyframes pop {
    from {
      transform: scale(0.3);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .enter,
    .orb,
    .running .orb,
    .running::before {
      animation: none;
    }
    .running::before {
      display: none;
    }
    .view {
      transition: none;
    }
  }
</style>
