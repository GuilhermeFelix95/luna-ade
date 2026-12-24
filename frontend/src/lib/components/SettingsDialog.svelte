<script lang="ts">
  import { onMount } from 'svelte';
  import { Settings } from '../../../bindings/luna/internal/app';
  import { app, loadPreferences } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';

  let dialog: HTMLDialogElement;
  let key = $state('');
  let failure = $state('');

  const preferences = $derived(app.preferences);
  const programs = $derived([
    { id: 'claude', label: texts.claudePath, found: preferences?.claude },
    { id: 'claude-agent-acp', label: texts.adapterPath, found: preferences?.adapter },
    { id: 'codex', label: texts.codexPath, found: preferences?.codex },
    { id: 'codex-acp', label: texts.codexAdapterPath, found: preferences?.codexAdapter },
    { id: 'opencode', label: texts.openCodePath, found: preferences?.openCode },
    { id: 'editor', label: texts.editorPath, found: preferences?.editor },
  ]);

  onMount(() => {
    dialog.showModal();
    void run(async () => {});
  });

  async function run(action: () => Promise<unknown>) {
    failure = '';
    try {
      await action();
      await loadPreferences();
    } catch (error) {
      failure = errorText(error);
    }
  }

  async function save() {
    if (key) await run(() => Settings.SetKey(key));
    key = '';
    if (!failure) dialog.close();
  }
</script>

<dialog bind:this={dialog} onclose={() => (app.settingsOpen = false)}>
  <h2>{texts.settings}</h2>
  {#each programs as program (program.id)}
    <div class="program">
      <span>{program.label}</span>
      <button onclick={() => run(() => Settings.PickPath(program.id))}>{texts.choose}</button>
      <p class="detail">
        {program.found?.path || texts.notFound}
        {#if program.found?.version}<br />{program.found.version}{/if}
      </p>
    </div>
  {/each}
  <label>
    {texts.apiKey}
    <input
      type="password"
      autocomplete="off"
      bind:value={key}
      placeholder={preferences?.hasKey ? texts.keyStored : ''}
      onkeydown={(e) => e.key === 'Enter' && save()}
    />
  </label>
  <p class="detail">{texts.keyNote}</p>
  {#if preferences?.hasKey}
    <button class="quiet" onclick={() => run(() => Settings.SetKey(''))}>{texts.removeKey}</button>
  {/if}
  {#if failure}<p class="failure" role="alert">{failure}</p>{/if}
  <div class="actions">
    <button onclick={() => dialog.close()}>{texts.close}</button>
    <button class="primary" disabled={!key} onclick={save}>{texts.save}</button>
  </div>
</dialog>

<style>
  .program {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    margin-top: 10px;
  }
  .program p {
    grid-column: 1 / -1;
    margin: 2px 0 0;
  }
  label {
    display: grid;
  }
  .failure {
    color: var(--error);
  }
</style>
