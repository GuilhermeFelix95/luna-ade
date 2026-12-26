<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { revealAdvance } from '../reveal.ts';

  // Smooth OpenCode-like reveal for newly arriving text without flicker,
  // per-frame layout reads, or sudden speed jumps.
  let {
    text,
    fresh = false,
    writing = false,
    children,
  }: {
    text: string;
    fresh?: boolean;
    writing?: boolean;
    children: Snippet<[string]>;
  } = $props();

  const MIN_FRAME_MS = 32;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = $state(untrack(() => (fresh && !still ? 0 : text.length)));
  let carry = 0;
  let frame = 0;
  let before = 0;

  function step(now: number) {
    const dt = now - before;
    if (dt < MIN_FRAME_MS && shown < text.length) {
      frame = requestAnimationFrame(step);
      return;
    }
    before = now;
    const res = revealAdvance(text, shown, carry, dt);
    carry = res.carry;
    shown = res.shown;
    frame = shown < text.length ? requestAnimationFrame(step) : 0;
  }

  $effect(() => {
    const length = text.length;
    untrack(() => {
      if (still || shown >= length) {
        shown = length;
        carry = 0;
        return;
      }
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
    width: 2.5px;
    height: 1.02em;
    margin-left: 2px;
    vertical-align: text-bottom;
    content: '';
    background: var(--accent);
    border-radius: 999px;
    animation: cursor-fade 950ms cubic-bezier(0.4, 0, 0.2, 1) infinite alternate;
  }
  @keyframes cursor-fade {
    from {
      opacity: 0.9;
    }
    to {
      opacity: 0.14;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .writing :global(.md > p:last-child::after),
    .writing :global(.md > :is(ul, ol):last-child > li:last-child > p:last-child::after),
    .writing :global(.md > :not(p, ul, ol):last-child::after) {
      animation: none;
    }
  }
</style>
