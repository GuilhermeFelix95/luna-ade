<script lang="ts">
  import { onMount } from 'svelte';
  import { Voice } from '../../../bindings/luna/internal/app';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import { refreshVoice, voice } from '../voice.svelte.ts';
  import Choice from './Choice.svelte';

  let failure = $state('');
  let busy = $state(false);

  const status = $derived(voice.status);

  const languages = [
    { value: 'pt', name: texts.voiceLangPt, detail: 'pt-BR' },
    { value: 'en', name: texts.voiceLangEn, detail: 'en' },
    { value: 'es', name: texts.voiceLangEs, detail: 'es' },
    { value: 'auto', name: texts.voiceLangAuto, detail: 'Auto' },
  ];

  onMount(() => {
    void refreshVoice();
  });

  async function download(modelId: string) {
    failure = '';
    busy = true;
    try {
      await Voice.Download(modelId);
      await refreshVoice();
    } catch (error) {
      failure = errorText(error);
      await refreshVoice();
    } finally {
      busy = false;
    }
  }

  async function cancel() {
    failure = '';
    try {
      await Voice.CancelDownload();
    } catch (error) {
      failure = errorText(error);
    }
  }

  async function useModel(modelId: string) {
    failure = '';
    try {
      await Voice.SetModel(modelId);
      await refreshVoice();
    } catch (error) {
      failure = errorText(error);
    }
  }

  async function setLanguage(lang: string) {
    failure = '';
    try {
      await Voice.SetLanguage(lang);
      await refreshVoice();
    } catch (error) {
      failure = errorText(error);
    }
  }

  async function removeModel(modelId: string) {
    failure = '';
    try {
      await Voice.RemoveModel(modelId);
      await refreshVoice();
    } catch (error) {
      failure = errorText(error);
    }
  }

  async function uninstallAll() {
    failure = '';
    try {
      await Voice.Uninstall();
      await refreshVoice();
    } catch (error) {
      failure = errorText(error);
    }
  }
</script>

{#if failure || status?.error}
  <p class="failure" role="alert">{failure || status?.error}</p>
{/if}

{#if status}
  {#if status.downloading}
    <div class="progress-box" role="status" aria-live="polite">
      <div class="progress-head">
        <span>{status.stage || texts.voiceDownloading}</span>
        <strong>{status.progress}%</strong>
      </div>
      <div class="bar">
        <div class="fill" style:width={`${status.progress}%`}></div>
      </div>
      <div class="progress-actions">
        <button type="button" class="quiet" onclick={cancel}>{texts.cancel}</button>
      </div>
    </div>
  {/if}

  <div class="models">
    {#each status.models as model (model.id)}
      <div class="set">
        <div class="info">
          <div class="title-row">
            <b>{model.name}</b>
            <span class="size">~{model.sizeMB} MB</span>
            {#if status.ready && status.model === model.id}
              <span class="badge ok">{texts.voiceActiveBadge}</span>
            {:else if model.installed}
              <span class="badge">{texts.voiceInstalledBadge}</span>
            {:else if model.recommended}
              <span class="badge accent">{texts.voiceRecommendedBadge}</span>
            {/if}
          </div>
          <small>{model.detail}</small>
        </div>
        <div class="actions">
          {#if model.installed && status.binaryInstalled}
            {#if !(status.ready && status.model === model.id)}
              <button
                type="button"
                disabled={busy || status.downloading}
                onclick={() => useModel(model.id)}
              >
                {texts.voiceUseModelBtn}
              </button>
            {/if}
            <button
              type="button"
              class="quiet"
              disabled={busy || status.downloading}
              onclick={() => removeModel(model.id)}
            >
              {texts.voiceRemoveModel}
            </button>
          {:else}
            <button
              type="button"
              class={model.recommended && !status.ready ? 'primary' : ''}
              disabled={busy || status.downloading}
              onclick={() => download(model.id)}
            >
              {status.binaryInstalled ? texts.voiceDownloadModelBtn : texts.voiceDownloadBtn}
            </button>
          {/if}
        </div>
      </div>
    {/each}
  </div>

  <section class="lang-section">
    <h4>{texts.voiceLanguage}</h4>
    <Choice
      label={texts.voiceLanguage}
      value={status.language}
      options={languages}
      onpick={setLanguage}
    />
    <p class="note">{texts.voiceLanguageHint}</p>
  </section>

  {#if status.binaryInstalled || status.models.some((m) => m.installed)}
    <div class="footer-actions">
      <button
        type="button"
        class="quiet danger-btn"
        disabled={busy || status.downloading}
        onclick={uninstallAll}
      >
        {texts.voiceUninstallAll}
      </button>
    </div>
  {/if}

  <p class="note">{texts.voiceNote}</p>
{/if}

<style>
  .failure {
    margin: 0 0 12px;
    padding: 8px 12px;
    color: var(--danger);
    background: color-mix(in srgb, var(--danger) 12%, transparent);
    border-radius: 8px;
  }
  .progress-box {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    margin-bottom: 12px;
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .progress-head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 13px;
  }
  .bar {
    height: 6px;
    background: var(--line);
    border-radius: 999px;
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--accent);
    transition: width 150ms ease;
  }
  .progress-actions {
    display: flex;
    justify-content: flex-end;
  }
  .set {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 6px 16px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
  }
  .info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .size {
    font-size: 12px;
    color: var(--muted);
  }
  .badge {
    padding: 1px 7px;
    font-size: 11px;
    font-weight: 500;
    border-radius: 999px;
    background: var(--raise);
    color: var(--muted);
  }
  .badge.ok {
    color: var(--ok);
    background: color-mix(in srgb, var(--ok) 15%, transparent);
  }
  .badge.accent {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }
  small {
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .lang-section {
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  .lang-section h4 {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 600;
  }
  .footer-actions {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    display: flex;
    justify-content: flex-end;
  }
  .danger-btn {
    color: var(--danger);
  }
  .note {
    margin: 12px 0 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.45;
  }
</style>
