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
  /* Sidebar variant: active states animate; Pane keeps the original moon. */
  .live {
    position: relative;
  }
  .live.starting {
    animation: start-pulse 1.8s ease-in-out infinite alternate;
  }
  .live.running {
    animation: wax 1.8s ease-in-out infinite alternate;
  }
  .live.running::after {
    content: '';
    position: absolute;
    inset: -3px;
    border-radius: 50%;
    box-shadow: 0 0 7px 1px var(--accent);
    opacity: 0.2;
    animation: halo 1.8s ease-in-out infinite alternate;
    pointer-events: none;
  }
  .live.waiting_approval {
    animation: wait-glow 1.8s ease-in-out infinite alternate;
  }
  @keyframes wax {
    from {
      box-shadow: inset 3px 0 0 var(--accent);
    }
    to {
      box-shadow: inset 10px 0 0 var(--accent);
    }
  }
  @keyframes start-pulse {
    from {
      opacity: 0.55;
      box-shadow:
        inset 3px 0 0 var(--muted),
        0 0 0 transparent;
    }
    to {
      opacity: 1;
      box-shadow:
        inset 3px 0 0 var(--muted),
        0 0 6px var(--muted);
    }
  }
  @keyframes halo {
    from {
      opacity: 0.12;
      transform: scale(0.92);
    }
    to {
      opacity: 0.55;
      transform: scale(1.1);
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
