<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { revealStep } from '../reveal.ts';

  // Smooth ~60 FPS reveal for newly arriving text without flicker or extra ticks.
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
    if (now - before >= 16) {
      const next = revealStep(text, shown, Math.min(now - before, 50), deadline - now);
      if (next !== shown) {
        shown = next;
        onstep?.();
      }
      before = now;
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
      deadline = performance.now() + 420;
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
    width: 6px;
    height: 1.02em;
    margin-left: 3px;
    vertical-align: text-bottom;
    content: '';
    background: var(--accent);
    border-radius: 2px;
    will-change: opacity;
    animation: cursor-fade 880ms ease-in-out infinite alternate;
  }
  @keyframes cursor-fade {
    from {
      opacity: 0.95;
    }
    to {
      opacity: 0.18;
    }
  }
</style>
