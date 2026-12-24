<script lang="ts">
  import type { Project } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';

  let {
    projects,
    initial,
    onanswer,
  }: {
    projects: Project[];
    initial: string;
    onanswer: (
      choice: { projectId: string; agentId: string; title: string; allowAll: boolean } | null,
    ) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let projectId = $state('');
  let title = $state('');
  let agentId = $state('claude-acp');
  // Every new session starts asking.
  let permission = $state('ask');
  $effect.pre(() => {
    projectId = initial;
  });
  $effect(() => dialog.showModal());
</script>

<dialog
  bind:this={dialog}
  onclose={() =>
    onanswer(
      dialog.returnValue === 'ok'
        ? { projectId, agentId, title, allowAll: permission === 'all' }
        : null,
    )
  }
>
  <form method="dialog">
    <h2>{texts.newSession}</h2>
    <label>
      {texts.project}
      <select bind:value={projectId}>
        {#each projects as project (project.id)}
          <option value={project.id}>{project.name}</option>
        {/each}
      </select>
    </label>
    <label>
      {texts.agent}
      <select bind:value={agentId}>
        {#each Object.entries(texts.agentOptions) as [id, name] (id)}
          <option value={id}>{name}</option>
        {/each}
      </select>
    </label>
    <fieldset>
      <legend>{texts.permissions}</legend>
      <label><input type="radio" bind:group={permission} value="ask" />{texts.askPermission}</label>
      <label><input type="radio" bind:group={permission} value="all" />{texts.allowAll}</label>
      {#if permission === 'all'}<p class="warning">{texts.allowAllWarning}</p>{/if}
    </fieldset>
    <label>{texts.title}<input bind:value={title} maxlength="80" /></label>
    <p class="detail">{texts.newSessionNote}</p>
    <!-- Enter in the title submits the first submit button: create. -->
    <div class="actions reverse">
      <button class="primary" value="ok">{texts.create}</button>
      <button value="" formnovalidate>{texts.cancel}</button>
    </div>
  </form>
</dialog>

<style>
  fieldset {
    display: grid;
    gap: 4px;
    margin-top: 10px;
    border: 0;
  }
  legend {
    margin-bottom: 4px;
  }
  fieldset label {
    display: flex;
    gap: 8px;
    align-items: center;
    margin: 0;
  }
  .warning {
    color: var(--error);
    font-size: 12px;
  }
</style>
