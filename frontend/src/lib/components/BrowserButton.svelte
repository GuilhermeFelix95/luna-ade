<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  // Shown while the agent has the user's browser; a click takes it away.
  let {
    session,
    opening,
    sent,
    onfail,
  }: {
    session: Session;
    opening: boolean; // a message that asks for the browser is going out
    sent: number; // changes with the conversation, to read the state again
    onfail: (error: unknown) => void;
  } = $props();

  let on = $state(false);
  const hint = $derived(opening && !on ? texts.browserOpening : texts.browserOn);

  $effect(() => {
    void sent;
    void opening;
    Sessions.BrowserOn(session.id).then((value) => (on = value), onfail);
  });

  async function off() {
    try {
      await Sessions.BrowserOff(session.id);
      on = false;
    } catch (error) {
      onfail(error);
    }
  }
</script>

{#if on || opening}
  <button
    type="button"
    class={['globe', { busy: opening && !on }]}
    aria-pressed="true"
    aria-label={hint}
    title={hint}
    disabled={!on}
    onclick={off}
  >
    <Icon name="globe" />
  </button>
{/if}

<style>
  .globe {
    width: 30px;
    flex: none;
    padding: 0;
    color: var(--on-accent);
    background: var(--accent);
    border-radius: 999px;
  }
  .busy {
    animation: blink 1s ease-in-out infinite alternate;
  }
  @keyframes blink {
    to {
      opacity: 0.35;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .busy {
      animation: none;
    }
  }
</style>
