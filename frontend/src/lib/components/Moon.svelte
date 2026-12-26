<script lang="ts">
  let { status, live = false }: { status: string; live?: boolean } = $props();
</script>

<!-- Decorative: the status is always written next to it. -->
<span class={['moon', status, { live }]} aria-hidden="true"></span>

<style>
  .moon {
    flex: none;
    width: 13px;
    height: 13px;
    margin-top: 3px;
    border-radius: 50%;
    border: 1.5px solid var(--muted);
  }
  .starting {
    box-shadow: inset 3px 0 0 var(--muted);
  }
  .running {
    border-color: var(--accent);
    box-shadow: inset 7px 0 0 var(--accent);
    animation: wax 1.8s ease-in-out infinite alternate;
  }
  .waiting_approval {
    border-color: var(--moon);
    background: var(--moon);
    box-shadow: 0 0 6px var(--moon);
  }
  .idle {
    background: linear-gradient(90deg, var(--muted) 50%, transparent 50%);
  }
  .error {
    border-color: var(--error);
  }
  /* Sidebar variant: active states animate as crisp spinning arcs; Pane keeps the original moon. */
  .live {
    position: relative;
  }
  .live.starting {
    border-color: color-mix(in srgb, var(--muted) 28%, transparent);
    border-top-color: var(--muted);
    box-shadow: none;
    animation: spin 1.1s linear infinite;
  }
  .live.running {
    border-color: color-mix(in srgb, var(--accent) 22%, transparent);
    border-top-color: var(--accent);
    border-right-color: var(--accent);
    box-shadow: none;
    animation: spin 0.9s linear infinite;
  }
  .live.waiting_approval {
    animation: wait-glow 1.8s ease-in-out infinite alternate;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes wax {
    from {
      box-shadow: inset 3px 0 0 var(--accent);
    }
    to {
      box-shadow: inset 10px 0 0 var(--accent);
    }
  }
  @keyframes wait-glow {
    from {
      box-shadow: 0 0 4px var(--moon);
    }
    to {
      box-shadow: 0 0 9px 2px var(--moon);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .moon,
    .moon::after {
      animation: none;
    }
  }
</style>
