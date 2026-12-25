<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import { revealStep } from '../reveal.ts';

  // Text that grows is typed on screen. fresh: it has just arrived, so it starts
  // empty; otherwise what is already there is shown at once.
  let {
    text,
    fresh = false,
    writing = false,
    onstep,
    children,
  }: {
    text: string;
    fresh?: boolean;
    writing?: boolean;
    onstep?: () => void;
    children: Snippet<[string]>;
  } = $props();

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = $state(untrack(() => (fresh && !still ? 0 : text.length)));
  let frame = 0;
  let deadline = 0;
  let before = 0;

  function step(now: number) {
    // About 30 times a second: each step parses the text again.
    if (now - before >= 30) {
      shown = revealStep(text, shown, Math.min(now - before, 50), deadline - now);
      before = now;
      if (onstep) void tick().then(onstep);
    }
    frame = shown < text.length ? requestAnimationFrame(step) : 0;
  }

  $effect(() => {
    const length = text.length;
    untrack(() => {
      if (still || shown >= length) {
        shown = length;
        return;
      }
      deadline = performance.now() + 500;
      if (!frame) {
        before = performance.now();
        frame = requestAnimationFrame(step);
      }
    });
  });
  $effect(() => () => cancelAnimationFrame(frame));
</script>

<div class={['typed', { writing: writing || shown < text.length }]}>
  {@render children(text.slice(0, shown))}
</div>

<style>
  .typed {
    display: contents;
  }
  .writing :global(.md > p:last-child::after),
  .writing :global(.md > :is(ul, ol):last-child > li:last-child > p:last-child::after),
  .writing :global(.md > :not(p, ul, ol):last-child::after) {
    display: inline-block;
    width: 7px;
    height: 1.05em;
    margin-left: 2px;
    vertical-align: text-bottom;
    content: '';
    background: var(--accent);
    border-radius: 1px;
    animation: blink 1s steps(2, start) infinite;
  }
  @keyframes blink {
    to {
      visibility: hidden;
    }
  }
</style>
