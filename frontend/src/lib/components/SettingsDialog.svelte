<script lang="ts">
  import { onMount } from 'svelte';
  import { Settings } from '../../../bindings/luna/internal/app';
  import { app, loadConnections, loadPreferences, setOpenAs } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import BrowserPage from './BrowserPage.svelte';
  import Icon from './Icon.svelte';
  import LoginTerminal from './LoginTerminal.svelte';
  import PluginsPage from './PluginsPage.svelte';
  import { plugins, setTheme } from '../plugins/plugins.svelte.ts';

  let dialog: HTMLDialogElement;
  let failure = $state('');
  let section = $state('general');
  let found = $state<boolean>(); // the browser, once its page asked
  let connecting = $state(false); // the login terminal is on screen
  let ended = $state(false); // the login command finished
  function show(id: string) {
    section = id;
    connecting = false; // leaving a page ends its login
    failure = '';
  }
  function connect() {
    ended = false;
    connecting = !connecting;
  }
  function loginEnded() {
    ended = true;
    void check();
  }

  const preferences = $derived(app.preferences);
  const states = $derived(app.connections);
  const claude = $derived.by(() => {
    if (!preferences) return undefined;
    return preferences.claude.path && preferences.adapter.path ? states.claude : 'missing';
  });
  // The id of a CLI is also the name of its program.
  const clis = $derived([
    {
      id: 'claude',
      name: texts.claude,
      state: claude,
      programs: [
        { id: 'claude', found: preferences?.claude },
        { id: 'claude-agent-acp', found: preferences?.adapter },
      ],
    },
    {
      id: 'codex',
      name: 'Codex',
      state: states.codex,
      programs: [
        { id: 'codex', found: preferences?.codex },
        { id: 'codex-acp', found: preferences?.codexAdapter },
      ],
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      state: states.openCode,
      programs: [{ id: 'opencode', found: preferences?.openCode }],
    },
    {
      id: 'agy',
      name: 'Antigravity',
      state: states.antigravity,
      programs: [{ id: 'agy', found: preferences?.antigravity }],
    },
  ]);
  const cli = $derived(clis.find((c) => c.id === section));
  const pages: Record<string, string> = { plugins: texts.plugins, browser: texts.browser };
  const title = $derived(cli?.name ?? pages[section] ?? texts.general);
  const themes = $derived(
    plugins.list
      .filter((p) => p.enabled && !p.error)
      .flatMap((p) => (p.themes ?? []).map((t) => ({ value: `${p.id}/${t.id}`, name: t.name }))),
  );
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

<dialog
  class="settings"
  aria-label={texts.settings}
  bind:this={dialog}
  onclose={() => (app.settingsOpen = false)}
>
  <nav aria-label={texts.settingsNav}>
    <h2>{texts.settings}</h2>
    <!-- svelte-ignore a11y_autofocus -->
    <button autofocus aria-current={section === 'general'} onclick={() => show('general')}>
      {texts.general}
    </button>
    <button aria-current={section === 'plugins'} onclick={() => show('plugins')}>
      {texts.plugins}
    </button>
    <button aria-current={section === 'browser'} onclick={() => show('browser')}>
      {texts.browser}
    </button>
    <p>{texts.clis}</p>
    {#each clis as item (item.id)}
      <button
        aria-current={section === item.id}
        title="{item.name}: {label(item.state)}"
        onclick={() => show(item.id)}
      >
        {item.name}<span class={['dot', item.state]} aria-hidden="true"></span>
      </button>
    {/each}
  </nav>

  <div class="pane">
    <header>
      <h3>{title}</h3>
      {#if cli}<span class={['state', cli.state]}>{label(cli.state)}</span>{/if}
      {#if section === 'browser' && found !== undefined}
        <span class={['state', found ? 'ok' : 'missing']}>
          {found ? texts.browserReady : texts.connection.missing}
        </span>
      {/if}
      <button
        class="quiet"
        aria-label={texts.close}
        title={texts.close}
        onclick={() => dialog.close()}
      >
        <Icon name="close" />
      </button>
    </header>
    <div class="body">
      {#if failure}<p class="failure" role="alert">{failure}</p>{/if}
      {#if section === 'plugins'}
        <PluginsPage />
      {:else if section === 'browser'}
        <BrowserPage onfound={(value) => (found = value)} />
      {:else if !cli}
        <section>
          <h4>{texts.openAs}</h4>
          <div class="openas" role="radiogroup" aria-label={texts.openAs}>
            {#each
              [
                ['chat', texts.openAsChat],
                ['term', texts.openAsTerm],
              ] as [value, name] (value)
            }
              <button
                role="radio"
                aria-checked={app.openAs === value}
                class={{ on: app.openAs === value }}
                onclick={() => setOpenAs(value)}
              >
                {name}
              </button>
            {/each}
          </div>
          <p class="note">{texts.openAsHint[app.openAs === 'term' ? 'term' : 'chat']}</p>
        </section>
        <section>
          <div class="set">
            <b>{texts.theme}</b>
            <small>{texts.themeHint}</small>
            <select
              aria-label={texts.theme}
              value={themes.some((t) => t.value === plugins.theme) ? plugins.theme : ''}
              onchange={(e) => run(() => setTheme(e.currentTarget.value))}
            >
              <option value="">Luna</option>
              {#each themes as theme (theme.value)}
                <option value={theme.value}>{theme.name}</option>
              {/each}
            </select>
          </div>
        </section>
        <section>
          <div class="set">
            <b>{texts.editorPath}</b>
            <small>{preferences?.editor.path || texts.notFound}</small>
            <button onclick={() => pick('editor')}>{texts.choose}</button>
          </div>
        </section>
      {:else}
        <section>
          <h4>{texts.account}</h4>
          {#if cli.state === 'missing'}
            <p class="note">{texts.installNote(cli.name)}</p>
          {:else if cli.id === 'claude'}
            <div class="set">
              <b>{label(cli.state)}</b>
              <small>
                {texts.claudeLoginNote}
                {#if cli.state === 'disconnected'}{texts.runClaudeLogin}{/if}
              </small>
            </div>
          {:else}
            <div class="set">
              <b>{label(cli.state)}</b>
              <small>{texts.loginNote(cli.id)}</small>
              <button disabled={!cli.state} onclick={connect}>
                {!connecting ? texts.connect : ended ? texts.close : texts.cancel}
              </button>
            </div>
            {#if connecting}
              {#key cli.id}<LoginTerminal program={cli.id} onexit={loginEnded} />{/key}
            {/if}
          {/if}
        </section>
        <section>
          <h4>{texts.programs}</h4>
          {#each cli.programs as program (program.id)}
            <div class="set">
              <b>{program.id}</b>
              <small>
                {program.found?.path || texts.notFound}{#if program.found?.version}
                  , {program.found.version}
                {/if}
              </small>
              <button onclick={() => pick(program.id)}>{texts.choose}</button>
            </div>
          {/each}
        </section>
      {/if}
    </div>
  </div>
</dialog>

<style>
  .settings {
    width: 820px;
    max-width: 94vw;
    height: 560px;
    max-height: 90vh;
    padding: 0;
    overflow: hidden;
  }
  .settings[open] {
    display: flex;
  }
  .settings::backdrop {
    backdrop-filter: none;
  }
  nav {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 2px;
    width: 200px;
    padding: 16px 10px;
    overflow: auto;
    background: var(--raise);
  }
  nav h2 {
    padding: 0 8px;
    margin-bottom: 12px;
  }
  nav p {
    padding: 14px 8px 4px;
    color: var(--muted);
    font-size: 11.5px;
  }
  nav button {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: flex-start;
    background: transparent;
  }
  nav button[aria-current='true'] {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .dot {
    width: 7px;
    height: 7px;
    margin-left: auto;
    border-radius: 50%;
    background: var(--muted);
    opacity: 0.45;
  }
  .dot.connected {
    background: var(--add);
    opacity: 1;
  }
  .dot.disconnected {
    background: var(--error);
    opacity: 1;
  }
  .pane {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 14px 10px 24px;
  }
  h3 {
    font-size: 15px;
    font-weight: 600;
  }
  header button {
    display: flex;
    margin-left: auto;
  }
  .state {
    color: var(--muted);
    font-size: 12px;
  }
  .state.connected {
    color: var(--add);
  }
  .state.disconnected {
    color: var(--error);
  }
  .body {
    flex: 1;
    padding: 0 24px 20px;
    overflow: auto;
  }
  section {
    padding: 16px 0;
    border-top: 1px solid var(--line);
  }
  section:first-of-type {
    padding-top: 4px;
    border-top: 0;
  }
  h4 {
    margin-bottom: 10px;
    font-size: 13px;
    font-weight: 600;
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
  .note {
    margin-top: 8px;
    color: var(--muted);
  }
  .set {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 2px 16px;
  }
  .set + .set {
    margin-top: 14px;
  }
  .set small {
    grid-column: 1;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .set button,
  .set select {
    grid-column: 2;
    grid-row: 1 / span 2;
    min-width: 96px;
  }
  .failure {
    margin-bottom: 8px;
    color: var(--error);
  }
</style>
