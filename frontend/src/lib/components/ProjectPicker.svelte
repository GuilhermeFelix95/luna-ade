<script lang="ts">
  import { byRecentUse, matching, noProject } from '../projects.ts';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  // Where a new session goes: a saved project, none, or a folder to open.
  let { onpick, onopen }: { onpick: (projectId: string) => void; onopen: () => void } = $props();

  let dialog: HTMLDialogElement;
  let list = $state<HTMLDivElement>();
  let query = $state('');
  let at = $state(0);

  const found = $derived(matching(byRecentUse(app.projects, app.sessions), query));
  const open = $derived(found.filter((p) => !p.missing));

  $effect(() => {
    if (app.picking) {
      query = '';
      at = 0;
      dialog.showModal();
    } else dialog.close();
  });

  const close = () => (app.picking = false);

  function choose(action: () => void) {
    close();
    action();
  }

  // The arrows move in the list while the search keeps the focus.
  function onkeydown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      at = (at + step + open.length) % (open.length || 1);
      list?.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && open[at]) {
      event.preventDefault();
      const id = open[at].id;
      choose(() => onpick(id));
    }
  }
</script>

<!-- A click on the dialog itself is a click outside its contents. -->
<dialog
  bind:this={dialog}
  aria-label={texts.chooseProject}
  onclose={close}
  onclick={(event) => event.target === dialog && close()}
>
  <div class="body">
    <h2>{texts.newSession}</h2>
    <!-- svelte-ignore a11y_autofocus -->
    <input
      type="search"
      autofocus
      autocomplete="off"
      aria-label={texts.searchProject}
      placeholder={texts.searchProject}
      bind:value={query}
      oninput={() => (at = 0)}
      {onkeydown}
    />
    <div class="list" bind:this={list}>
      {#each found as project (project.id)}
        <button
          class={['opt', 'quiet', { sel: project.id === open[at]?.id }]}
          disabled={project.missing}
          onclick={() => choose(() => onpick(project.id))}
        >
          <Icon name="folder" />
          <span>
            {project.name}
            <small>{project.missing ? texts.missingAt(project.path) : project.path}</small>
          </span>
        </button>
      {:else}
        <p>{app.projects.length ? texts.noProjectFound : texts.noProjectSaved}</p>
      {/each}
    </div>
    <hr />
    <button class="opt quiet" onclick={() => choose(() => onpick(noProject))}>
      <Icon name="plus" />
      <span>{texts.noProject}<small>{texts.noProjectHint}</small></span>
    </button>
    <button class="opt quiet" onclick={() => choose(onopen)}>
      <Icon name="folder" />
      <span>{texts.openProject}<small>{texts.openProjectHint}</small></span>
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: 520px;
    max-width: 94vw;
    padding: 0;
  }
  .body {
    padding: 14px;
  }
  h2 {
    padding: 2px 6px 8px;
    font-size: 16px;
    font-weight: 600;
  }
  input {
    width: 100%;
    margin-bottom: 8px;
  }
  .list {
    display: grid;
    gap: 2px;
    max-height: 300px;
    overflow: auto;
  }
  .opt {
    display: flex;
    justify-content: flex-start;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 6px 10px;
    text-align: left;
    font-weight: 400;
    color: var(--text);
  }
  .opt.sel {
    background: var(--raise);
  }
  .opt span {
    min-width: 0;
  }
  small {
    display: block;
    overflow: hidden;
    color: var(--muted);
    font-size: 11.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  hr {
    margin: 8px 6px;
    border: 0;
    border-top: 1px solid var(--line);
  }
  p {
    padding: 14px 10px;
    color: var(--muted);
    font-size: 12px;
  }
</style>
