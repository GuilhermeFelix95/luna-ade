<script lang="ts">
  import type { Snippet } from 'svelte';

  // Claude Code / T3-style streaming: render chunks immediately as they arrive
  // without artificial typewriter lag or a blinking vertical cursor.
  let {
    text,
    fresh: _fresh = false,
    writing = false,
    children,
  }: {
    text: string;
    fresh?: boolean;
    writing?: boolean;
    children: Snippet<[string]>;
  } = $props();
</script>

<div class={['typed', { writing }]}>
  {@render children(text)}
</div>

<style>
  .typed {
    display: contents;
  }
  .writing :global(.md > :last-child) {
    animation: stream-fade 160ms ease-out;
  }
  @keyframes stream-fade {
    from {
      opacity: 0.65;
    }
    to {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .writing :global(.md > :last-child) {
      animation: none;
    }
  }
</style>
