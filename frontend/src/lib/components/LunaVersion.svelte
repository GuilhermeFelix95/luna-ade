<script lang="ts">
  import { Self } from '../../../bindings/luna/internal/app';
  import {
    checkUpdates,
    downloadUpdate,
    loadNotes,
    luna,
    openWhatsNew,
  } from '../selfupdate.svelte.ts';
  import { texts } from '../texts.ts';
  import Markdown from './Markdown.svelte';

  // The card stays behind the dialog: close it so the download is in sight.
  let { onupdate }: { onupdate: () => void } = $props();

  const offered = $derived(['found', 'downloading', 'ready'].includes(luna.step));
  const target = $derived(offered ? luna.latest : luna.version);

  $effect(() => {
    if (target) void loadNotes(target);
  });

  function act() {
    if (!offered) return void checkUpdates();
    if (luna.manual) return void Self.OpenPage();
    onupdate();
    if (luna.step === 'found') void downloadUpdate();
    else luna.notice = true;
  }
  function showWhatsNew() {
    onupdate();
    void openWhatsNew(luna.version);
  }
</script>

<section>
  <h4>Luna</h4>
  <div class="line">
    <span>
      {luna.version ? texts.self.version(luna.version) : texts.self.local}
      {#if offered}· {texts.self.newer(luna.latest)}{/if}
    </span>
    <div class="line-actions">
      {#if luna.version}
        <button type="button" class="quiet" onclick={showWhatsNew}>
          {texts.whatsNewButton}
        </button>
      {/if}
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
  </div>
  {#if !luna.version}
    <p class="note">{texts.self.never}</p>
  {:else if offered}
    {#if !luna.notes}
      <p class="note">{texts.self.changes}</p>
    {/if}
  {:else if luna.step === 'failed'}
    <p class="note failure">{luna.error}</p>
  {:else}
    <p class="note">{luna.step === 'current' ? texts.self.upToDate : texts.self.onOpen}</p>
  {/if}
  {#if luna.version && luna.notes && luna.notesVersion === target}
    <div class="release-notes">
      <p class="notes-title">{texts.self.changes} · {target}</p>
      <Markdown text={luna.notes} plain />
    </div>
  {/if}
</section>

<style>
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .line-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .line-actions button:last-child {
    min-width: 176px;
  }
  .failure {
    color: var(--error);
  }
  .release-notes {
    margin-top: 14px;
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--raise);
    box-shadow: inset 0 0 0 1px var(--line);
    max-height: min(360px, 45vh);
    overflow: auto;
  }
  .notes-title {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
</style>
