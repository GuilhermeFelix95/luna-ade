<script lang="ts">
  import { onMount } from 'svelte';
  import { Settings } from '../../../bindings/luna/internal/app';
  import { app, loadConnections, loadPreferences, setOpenAs } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import LoginTerminal from './LoginTerminal.svelte';

  let dialog: HTMLDialogElement;
  let failure = $state('');
  let connecting = $state('');
  let ended = $state(false); // the login command finished
  function connect(id: string) {
    ended = false;
    connecting = connecting === id ? '' : id;
  }
  function loginEnded() {
    ended = true;
    void check();
  }

  const preferences = $derived(app.preferences);
  const states = $derived(app.connections);
  const programs = $derived([
    { id: 'claude', label: 'claude', found: preferences?.claude },
    { id: 'claude-agent-acp', label: 'claude-agent-acp', found: preferences?.adapter },
    { id: 'codex', label: 'codex', found: preferences?.codex },
    { id: 'codex-acp', label: 'codex-acp', found: preferences?.codexAdapter },
    { id: 'opencode', label: 'opencode', found: preferences?.openCode },
    { id: 'agy', label: 'agy', found: preferences?.antigravity },
  ]);
  const clis = $derived([
    { id: 'codex', name: 'Codex', state: states.codex, adapter: preferences?.codexAdapter },
    { id: 'opencode', name: 'OpenCode', state: states.openCode, adapter: undefined },
    { id: 'agy', name: 'Antigravity', state: states.antigravity, adapter: undefined },
  ]);
  const claude = $derived.by(() => {
    if (!preferences) return '';
    return preferences.claude.path && preferences.adapter.path ? states.claude : 'missing';
  });
  const label = (state: string | undefined) =>
    texts.connection[state as keyof typeof texts.connection] ?? texts.connection.checking;

  onMount(() => {
    dialog.showModal();
    void run(async () => {});
    void check();
  });

  async function check() {
    try {
      await loadConnections();
    } catch (error) {
      failure = errorText(error);
    }
  }

  async function run(action: () => Promise<unknown>) {
    failure = '';
    try {
      await action();
      await loadPreferences();
    } catch (error) {
      failure = errorText(error);
    }
  }

  const pick = async (program: string) => {
    await run(() => Settings.PickPath(program));
    await check();
  };
</script>

<dialog class="settings" bind:this={dialog} onclose={() => (app.settingsOpen = false)}>
  <h2>{texts.settings}</h2>
  <p class="detail">{texts.openAs}</p>
  <div class="openas" role="radiogroup" aria-label={texts.openAs}>
    {#each
      [
        ['chat', texts.openAsChat],
        ['term', texts.openAsTerm],
      ] as [value, name] (value)
    }
      <!-- svelte-ignore a11y_autofocus -->
      <button
        role="radio"
        aria-checked={app.openAs === value}
        class={{ on: app.openAs === value }}
        autofocus={app.openAs === value}
        onclick={() => setOpenAs(value)}
      >
        {name}
      </button>
    {/each}
  </div>
  <p class="detail">{texts.openAsHint[app.openAs === 'term' ? 'term' : 'chat']}</p>
  <p class="detail">{texts.connections}</p>

  <div class="conn">
    <span><b>{texts.claude}</b> <span class={claude}>{label(claude)}</span></span>
    <span></span>
    <p class="detail">
      {texts.claudeLoginNote}
      {#if claude === 'disconnected'}{texts.runClaudeLogin}{/if}
    </p>
  </div>

  {#each clis as cli (cli.id)}
    <div class="conn">
      <span><b>{cli.name}</b> <span class={cli.state}>{label(cli.state)}</span></span>
      {#if cli.state === 'missing'}
        <button onclick={() => pick(cli.id)}>{texts.choose}</button>
        <p class="detail">{texts.installNote(cli.name)}</p>
      {:else}
        <button disabled={!cli.state} onclick={() => connect(cli.id)}>
          {connecting !== cli.id ? texts.connect : ended ? texts.close : texts.cancel}
        </button>
        <p class="detail">{texts.loginNote(cli.id)}</p>
        {#if cli.adapter && !cli.adapter.path}
          <p class="detail">{texts.errors.codex_adapter_not_found}</p>
        {/if}
      {/if}
      {#if connecting === cli.id}
        <LoginTerminal program={cli.id} onexit={loginEnded} />
      {/if}
    </div>
  {/each}

  <details>
    <summary>{texts.programPaths}</summary>
    {#each programs as program (program.id)}
      <div class="conn">
        <span>{program.label}</span>
        <button onclick={() => pick(program.id)}>{texts.choose}</button>
        <p class="detail">
          {program.found?.path || texts.notFound}
          {#if program.found?.version}<br />{program.found.version}{/if}
        </p>
      </div>
    {/each}
  </details>

  <div class="conn">
    <span>{texts.editorPath}</span>
    <button onclick={() => pick('editor')}>{texts.choose}</button>
    <p class="detail">{preferences?.editor.path || texts.notFound}</p>
  </div>

  {#if failure}<p class="failure" role="alert">{failure}</p>{/if}
  <div class="actions">
    <button onclick={() => dialog.close()}>{texts.close}</button>
  </div>
</dialog>

<style>
  .settings {
    width: 520px;
    max-height: 90vh;
    overflow: auto;
  }
  .openas {
    display: flex;
    gap: 2px;
    width: max-content;
    padding: 3px;
    background: var(--raise);
    border-radius: 10px;
  }
  .openas button {
    background: transparent;
  }
  .openas button.on {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .conn {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 2px 10px;
    margin-top: 8px;
    padding: 12px 14px;
    background: var(--raise);
    border-radius: 12px;
  }
  .conn :global(button) {
    background: var(--surface);
  }
  .conn p {
    grid-column: 1 / -1;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .conn > span > span {
    margin-left: 6px;
    color: var(--muted);
  }
  .conn > span > span.connected {
    color: var(--add);
  }
  .conn > span > span.disconnected {
    color: var(--error);
  }
  details {
    border-top: 1px solid var(--line);
    padding: 10px 0;
  }
  summary {
    cursor: pointer;
  }
  .failure {
    color: var(--error);
  }
</style>
