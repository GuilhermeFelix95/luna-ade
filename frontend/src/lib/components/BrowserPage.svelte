<script lang="ts">
  import { onMount } from 'svelte';
  import { Browser } from '../../../bindings/luna/internal/app';
  import type { BrowserStatus } from '../../../bindings/luna/internal/services';
  import { texts } from '../texts.ts';

  // Tells the dialog's header whether the browser was found.
  let { onfound }: { onfound: (found: boolean) => void } = $props();

  let status = $state<BrowserStatus | null>(null);
  let failure = $state('');

  async function run(action: () => Promise<unknown>) {
    failure = '';
    try {
      await action();
      status = await Browser.Status();
      onfound(!!status.program);
    } catch (error) {
      // These are written to be read: no prefix.
      failure = error instanceof Error ? error.message : String(error);
    }
  }

  onMount(() => void run(async () => {}));
</script>

{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
{#if status}
  <div class="set">
    <b>{texts.browserName}</b>
    <small>{status.program || texts.browserNotFound}</small>
    {#if status.program}
      <button onclick={() => run(() => Browser.Open())}>{texts.open}</button>
    {/if}
  </div>
  <div class="set">
    <b>{texts.browserAddress}</b>
    <small>{texts.browserAddressHint}</small>
    <input
      aria-label={texts.browserAddress}
      placeholder={status.address && !status.custom ? status.address : texts.browserAutomatic}
      value={status.custom}
      onchange={(e) => {
        const value = e.currentTarget.value;
        void run(() => Browser.SetAddress(value));
      }}
    />
  </div>
  <p class="note">{texts.browserNote}</p>
{/if}

<style>
  .set {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 2px 16px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
  }
  small {
    grid-column: 1;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  button,
  input {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
  input {
    width: 240px;
    padding: 7px 10px;
    color: inherit;
    font: inherit;
    background: var(--raise);
    border: 1px solid transparent;
    border-radius: 8px;
  }
  .note {
    margin-top: 12px;
    color: var(--muted);
  }
  .failure {
    color: var(--error);
  }
</style>
