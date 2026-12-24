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
    onanswer: (choice: { projectId: string; agentId: string; title: string } | null) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let projectId = $state('');
  let title = $state('');
  let agentId = $state('claude-acp');
  $effect.pre(() => {
    projectId = initial;
  });
  $effect(() => dialog.showModal());
</script>

<dialog
  bind:this={dialog}
  onclose={() => onanswer(dialog.returnValue === 'ok' ? { projectId, agentId, title } : null)}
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
    <label>{texts.title}<input bind:value={title} maxlength="80" /></label>
    <p class="detail">{texts.newSessionNote}</p>
    <!-- Enter in the title submits the first submit button: create. -->
    <div class="actions reverse">
      <button class="primary" value="ok">{texts.create}</button>
      <button value="" formnovalidate>{texts.cancel}</button>
    </div>
  </form>
</dialog>
