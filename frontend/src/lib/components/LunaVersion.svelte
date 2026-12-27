<script lang="ts">
  import { onMount } from 'svelte';
  import { Self, Updates } from '../../../bindings/luna/internal/app';
  import type { Update } from '../../../bindings/luna/internal/services';
  import {
    checkUpdates,
    downloadUpdate,
    loadNotes,
    luna,
    openWhatsNew,
  } from '../selfupdate.svelte.ts';
  import { app, attemptBackground, loadPreferences } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Markdown from './Markdown.svelte';
  import Switch from './Switch.svelte';

  // The card stays behind the dialog: close it so the download is in sight.
  let { onupdate }: { onupdate: () => void } = $props();

  type CliRow = Update & { state: 'new' | 'updating' | 'done' | 'failed' };
  let cliAuto = $state(true);
  let cliChecking = $state(false);
  let cliChecked = $state(false);
  let cliRows = $state<CliRow[]>([]);

  onMount(() => {
    void Updates.AutoUpdate().then(
      (on) => (cliAuto = on),
      () => {},
    );
  });

  async function toggleCliAuto() {
    const next = !cliAuto;
    cliAuto = next;
    try {
      await Updates.SetAutoUpdate(next);
    } catch {
      cliAuto = !next;
    }
  }

  async function checkClis() {
    cliChecking = true;
    try {
      const found = (await Updates.Check()) ?? [];
      cliRows = found.map((u) => ({ ...u, state: 'new' }));
      cliChecked = true;
    } finally {
      cliChecking = false;
    }
  }

  async function updateCli(row: CliRow) {
    row.state = 'updating';
    try {
      row.latest = await Updates.Run(row.program);
      row.state = 'done';
      app.updates++;
      void attemptBackground(loadPreferences);
    } catch {
      row.state = 'failed';
    }
  }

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

<section class="cli-section">
  <h4>{texts.cliUpdatesTitle}</h4>
  <div class="line">
    <div class="cli-desc">
      <b>{texts.cliAutoUpdate}</b>
      <small>{texts.cliAutoUpdateHint}</small>
    </div>
    <Switch label={texts.cliAutoUpdate} checked={cliAuto} onclick={toggleCliAuto} />
  </div>
  <div class="cli-check-row">
    <button type="button" disabled={cliChecking} onclick={checkClis}>
      {cliChecking ? texts.cliChecking : texts.cliCheckNow}
    </button>
    {#if cliChecked && !cliRows.length}
      <span class="note">{texts.cliAllUpToDate}</span>
    {/if}
  </div>
  {#if cliRows.length}
    <div class="cli-list">
      {#each cliRows as row (row.program)}
        <div class="cli-row">
          <span>
            {#if row.state === 'done'}
              {texts.updated(row.name, row.latest)}
            {:else if row.state === 'failed'}
              {texts.updateFailed(row.name)}
              <code>{row.command || `${row.program} update`}</code>
            {:else}
              {texts.updateAvailable(row.name, row.latest, row.current)}
            {/if}
          </span>
          {#if row.state !== 'done'}
            <button
              type="button"
              class="primary"
              disabled={row.state === 'updating'}
              onclick={() => updateCli(row)}
            >
              {row.state === 'updating'
                ? '…'
                : row.state === 'failed'
                  ? texts.tryAgain
                  : texts.update}
            </button>
          {/if}
        </div>
      {/each}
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
  .cli-section {
    margin-top: 20px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
  }
  .cli-desc {
    display: grid;
    gap: 2px;
  }
  .cli-desc b {
    font-weight: 600;
  }
  .cli-desc small {
    color: var(--muted);
    font-size: 12px;
  }
  .cli-check-row {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 12px;
  }
  .cli-list {
    display: grid;
    gap: 8px;
    margin-top: 12px;
  }
  .cli-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 10px;
    background: var(--raise);
    box-shadow: inset 0 0 0 1px var(--line);
    font-size: 13px;
  }
  .cli-row span {
    flex: 1;
    min-width: 0;
  }
</style>
