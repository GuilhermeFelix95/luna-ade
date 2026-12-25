<script lang="ts">
  import { onMount } from 'svelte';
  import { Self } from '../../../bindings/luna/internal/app';
  import { downloadUpdate, luna, restartLuna, startUpdates } from '../selfupdate.svelte.ts';
  import { megabytes } from '../selfupdate.ts';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';

  onMount(() => void startUpdates().catch(() => {}));

  const working = $derived(
    app.sessions.filter((s) => ['starting', 'running', 'waiting_approval'].includes(s.status))
      .length,
  );
  const close = () => (luna.notice = false);
  const page = () => void Self.OpenPage();
</script>

{#if luna.notice}
  <div class="card" role="status" data-luna="self-update">
    {#if luna.step === 'downloading'}
      <strong>{texts.self.downloading(luna.latest)}</strong>
      <progress max={luna.total || 1} value={luna.written}></progress>
      <p>{luna.total ? texts.self.size(megabytes(luna.written), megabytes(luna.total)) : ''}</p>
      <div class="actions"><button onclick={() => void Self.Cancel()}>{texts.cancel}</button></div>
    {:else if luna.step === 'ready' && working}
      <strong>{texts.self.working(working)}</strong>
      <p>{luna.error || texts.self.interrupts}</p>
      <div class="actions">
        <button onclick={restartLuna}>{texts.self.restartAnyway}</button>
        <button class="primary" onclick={close}>{texts.later}</button>
      </div>
    {:else if luna.step === 'ready'}
      <strong>{texts.self.ready(luna.latest)}</strong>
      <p>{luna.error || texts.self.reopens}</p>
      <div class="actions">
        <button onclick={close}>{texts.later}</button>
        <button class="primary" onclick={restartLuna}>{texts.self.restart}</button>
      </div>
    {:else if luna.step === 'failed'}
      <strong>{texts.self.failed}</strong>
      <p class="failure">{luna.error}. {texts.self.unchanged}</p>
      <div class="actions">
        <button class="link" onclick={page}>{texts.self.openPage}</button>
        <button onclick={close}>{texts.close}</button>
        <button class="primary" onclick={downloadUpdate}>{texts.tryAgain}</button>
      </div>
    {:else}
      <strong>{texts.self.available(luna.latest)}</strong>
      <p>{luna.manual ? texts.self.manual : texts.self.using(luna.version)}</p>
      <div class="actions">
        {#if !luna.manual}<button class="link" onclick={page}>{texts.self.changes}</button>{/if}
        <button onclick={close}>{texts.later}</button>
        <button class="primary" onclick={luna.manual ? page : downloadUpdate}>
          {luna.manual ? texts.self.openPage : texts.update}
        </button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .card {
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 30;
    width: 380px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 16px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: 0 12px 32px #0008;
  }
  p {
    margin: 0;
    color: var(--muted);
  }
  progress {
    width: 100%;
    height: 6px;
    accent-color: var(--accent);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 6px;
  }
  .failure {
    color: var(--error);
  }
  .link {
    margin-right: auto;
    padding: 0;
    background: none;
    border: 0;
    color: var(--accent);
    text-decoration: underline;
  }
</style>
