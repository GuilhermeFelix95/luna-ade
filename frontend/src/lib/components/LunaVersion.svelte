<script lang="ts">
  import { Self } from '../../../bindings/luna/internal/app';
  import { checkUpdates, downloadUpdate, luna } from '../selfupdate.svelte.ts';
  import { texts } from '../texts.ts';

  // The card stays behind the dialog: close it so the download is in sight.
  let { onupdate }: { onupdate: () => void } = $props();

  const offered = $derived(['found', 'downloading', 'ready'].includes(luna.step));

  function act() {
    if (!offered) return void checkUpdates();
    if (luna.manual) return void Self.OpenPage();
    onupdate();
    if (luna.step === 'found') void downloadUpdate();
    else luna.notice = true;
  }
</script>

<section>
  <h4>Luna</h4>
  <div class="line">
    <span>
      {luna.version ? texts.self.version(luna.version) : texts.self.local}
      {#if offered}· {texts.self.newer(luna.latest)}{/if}
    </span>
    <button
      class={{ primary: offered }}
      disabled={!luna.version || luna.step === 'checking'}
      onclick={act}
    >
      {#if luna.step === 'checking'}
        {texts.self.checking}
      {:else if offered}
        {luna.manual ? texts.self.openPage : texts.update}
      {:else}
        {texts.self.check}
      {/if}
    </button>
  </div>
  {#if !luna.version}
    <p class="note">{texts.self.never}</p>
  {:else if offered}
    <p class="note">
      <button class="link" onclick={() => void Self.OpenPage()}>{texts.self.changes}</button>
    </p>
  {:else if luna.step === 'failed'}
    <p class="note failure">{luna.error}</p>
  {:else}
    <p class="note">{luna.step === 'current' ? texts.self.upToDate : texts.self.onOpen}</p>
  {/if}
</section>

<style>
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .line button {
    min-width: 176px;
  }
  .failure {
    color: var(--error);
  }
  .link {
    padding: 0;
    background: none;
    border: 0;
    color: var(--accent);
    text-decoration: underline;
  }
</style>
