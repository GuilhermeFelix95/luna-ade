<script lang="ts">
  let { status }: { status: string } = $props();
</script>

<!-- Decorative: the status is always written next to it. -->
<span class={['moon', status]} aria-hidden="true"></span>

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
  @keyframes wax {
    from {
      box-shadow: inset 3px 0 0 var(--accent);
    }
    to {
      box-shadow: inset 10px 0 0 var(--accent);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .running {
      animation: none;
    }
  }
</style>
