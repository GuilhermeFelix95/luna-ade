<script lang="ts">
  import { onMount } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { PrepSetup } from '../../../bindings/luna/internal/services';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';

  let { projectId, onclose }: { projectId: string; onclose: () => void } = $props();

  let dialog: HTMLDialogElement;
  let setup = $state.raw<PrepSetup>();
  let files = $state<string[]>([]);
  let other = $state('');
  let command = $state('');
  let failure = $state('');

  const project = $derived(app.projects.find((p) => p.id === projectId)?.name ?? '');
  const exposed = $derived(
    setup?.candidates?.filter((c) => !c.ignored && files.includes(c.path)) ?? [],
  );

  onMount(async () => {
    dialog.showModal();
    try {
      setup = await Sessions.PrepSetup(projectId);
      files = [...(setup.files ?? [])];
      command = setup.command;
    } catch (error) {
      failure = errorText(error);
    }
  });

  async function save(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    try {
      await Sessions.SetPrep(projectId, other.trim() ? [...files, other] : files, command);
      app.prepChanges++;
      dialog.close();
    } catch (error) {
      failure = errorText(error);
    }
  }
</script>

<dialog bind:this={dialog} {onclose}>
  <form onsubmit={save}>
    <h2>{texts.prepTitle(project)}</h2>
    <p class="muted">{texts.prepScope}</p>
    <h3>{texts.prepFiles}</h3>
    <div class="files">
      {#each setup?.candidates ?? [] as candidate (candidate.path)}
        <label class="file">
          <input type="checkbox" value={candidate.path} bind:group={files} />
          <code>{candidate.path}</code>
          {#if !candidate.ignored}<small class="muted">{texts.notIgnored}</small>{/if}
        </label>
      {:else}
        <p class="muted">{texts.noIgnored}</p>
      {/each}
    </div>
    {#each exposed as c (c.path)}<p class="danger">{texts.exposed(c.path)}</p>{/each}
    <label class="field">
      {texts.prepOther}
      <input type="text" placeholder="config/local.yaml" bind:value={other} />
    </label>
    <label class="field">
      {texts.prepCommand}
      <input type="text" placeholder="pnpm install" bind:value={command} />
    </label>
    {#if setup?.suggestion && !command}
      <p class="muted">
        {texts.lockFound(setup.lock)}
        <button type="button" class="quiet" onclick={() => (command = setup?.suggestion ?? '')}>
          {texts.useCommand(setup.suggestion)}
        </button>
      </p>
    {/if}
    <p class="muted">{texts.prepWarning}</p>
    {#if failure}<p class="danger" role="alert">{failure}</p>{/if}
    <div class="actions">
      <button type="button" onclick={() => dialog.close()}>{texts.cancel}</button>
      <button class="primary" disabled={!setup}>{texts.save}</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: 500px;
    text-align: left;
  }
  h3 {
    margin-top: 14px;
    font-size: 13px;
  }
  .files {
    max-height: 180px;
    overflow: auto;
  }
  .file {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
  }
  .file input {
    width: auto;
    margin: 0;
  }
  .file code {
    flex: 1;
    overflow-wrap: anywhere;
  }
  .field {
    display: grid;
    gap: 4px;
    margin-top: 12px;
  }
  .field input {
    width: 100%;
    font-family: var(--mono, monospace);
  }
  .danger {
    color: var(--error);
  }
</style>
