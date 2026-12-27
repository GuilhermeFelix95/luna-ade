<script lang="ts">
  import LunaVersion from './LunaVersion.svelte';
  import APIProvidersPage from './APIProvidersPage.svelte';
  import { onMount } from 'svelte';
  import { Browser, Events } from '@wailsio/runtime';
  import { APIProviders, Settings } from '../../../bindings/luna/internal/app';
  import { ProviderConfig } from '../../../bindings/luna/internal/agent';
  import type { InstallInfo } from '../../../bindings/luna/internal/services';
  import {
    app,
    loadConnections,
    loadPreferences,
    setNotices,
    setAutoShowChanges,
    setAutoShowSteps,
    setNotifySound,
    setOpenAs,
    setPlanAutoImplement,
  } from '../state.svelte.ts';
  import { playNoticeSound } from '../sound.ts';
  import {
    applyFont,
    applyThemeMode,
    DEFAULT_FONT_SIZE,
    FONT_OPTIONS,
    loadFontFamily,
    loadFontSize,
    loadThemeMode,
    MAX_FONT_SIZE,
    MIN_FONT_SIZE,
    type FontChoice,
    type ThemeMode,
  } from '../appearance.ts';
  import {
    detectLocale,
    loadLanguagePreference,
    saveLanguagePreference,
    type LanguagePreference,
  } from '../i18n.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import BrowserPage from './BrowserPage.svelte';
  import Choice from './Choice.svelte';
  import Icon from './Icon.svelte';
  import PluginsPage from './PluginsPage.svelte';
  import Switch from './Switch.svelte';
  import VoicePage from './VoicePage.svelte';
  import { voice } from '../voice.svelte.ts';
  import { plugins, setTheme, themeList } from '../plugins/plugins.svelte.ts';

  let dialog: HTMLDialogElement;
  let failure = $state('');
  let section = $state('general');
  $effect(() => {
    if (app.settingsOpen && app.settingsSection) {
      section = app.settingsSection;
      app.settingsSection = '';
    }
  });
  let themeMode = $state<ThemeMode>(loadThemeMode());
  let languagePref = $state<LanguagePreference>(loadLanguagePreference());
  let fontSize = $state(loadFontSize());
  let fontFamily = $state<FontChoice>(loadFontFamily());
  function setThemeModeChoice(next: string) {
    themeMode = next as ThemeMode;
    applyThemeMode(themeMode);
  }
  function setLanguageChoice(next: string) {
    const pref = next as LanguagePreference;
    if (pref === languagePref) return;
    languagePref = saveLanguagePreference(pref);
    window.location.reload();
  }
  function setFontSize(next: number) {
    fontSize = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, next));
    applyFont(fontSize, fontFamily);
  }
  function setFontFamily(next: string) {
    fontFamily = next as FontChoice;
    applyFont(fontSize, fontFamily);
  }
  let found = $state<boolean>(); // the browser, once its page asked
  let connecting = $state(''); // id of the CLI whose login terminal is on screen
  let ended = $state(false); // the login command finished
  let installing = $state(''); // id of the program whose installer is on screen
  let installDone = $state(false);
  let copiedId = $state('');
  let installSpecs = $state.raw<InstallInfo[]>([]);
  let activateAfterLogin = $state(''); // CLI id to enable in Luna engine after login exits
  let lunaProfiles = $state.raw<ProviderConfig[]>([]);
  let opencodeOpen = $state(false);
  let opencodeKind = $state<'opencode-zen' | 'opencode-go'>('opencode-go');
  let opencodeKey = $state('');
  let lunaBusy = $state('');
  let codexWaiting = $state(false);

  const loadLunaProfiles = () =>
    APIProviders.List()
      .then((list) => (lunaProfiles = list ?? []))
      .catch(() => {});

  const loadInstallSpecs = () =>
    Settings.InstallCommands()
      .then((list) => (installSpecs = list ?? []))
      .catch(() => {});

  const installFor = (id: string) => installSpecs.find((s) => s.program === id);

  const lunaProfileFor = (cliId: string) => {
    const kinds =
      cliId === 'opencode'
        ? ['opencode-zen', 'opencode-go']
        : [
            {
              claude: 'claude-cli',
              codex: 'openai-codex',
              agy: 'antigravity-cli',
            }[cliId] ?? '',
          ];
    return lunaProfiles.find((p) => kinds.includes(p.kind));
  };

  async function enableLunaBridge(cliId: string) {
    const map: Record<string, { kind: string; name: string }> = {
      claude: { kind: 'claude-cli', name: 'Claude Code (-p)' },
      agy: { kind: 'antigravity-cli', name: 'Antigravity (-p)' },
    };
    const spec = map[cliId];
    if (!spec) return;
    lunaBusy = cliId;
    failure = '';
    try {
      await APIProviders.Save(
        new ProviderConfig({ kind: spec.kind, name: spec.name, maxSubagents: 4 }),
        '',
      );
      await loadLunaProfiles();
    } catch (error) {
      failure = errorText(error);
    } finally {
      lunaBusy = '';
    }
  }

  async function disableLunaProfile(cliId: string) {
    const prof = lunaProfileFor(cliId);
    if (!prof) return;
    lunaBusy = cliId;
    failure = '';
    try {
      await APIProviders.Delete(prof.id);
      await loadLunaProfiles();
    } catch (error) {
      failure = errorText(error);
    } finally {
      lunaBusy = '';
    }
  }

  async function startCodexOAuth() {
    lunaBusy = 'codex';
    failure = '';
    try {
      const url = await APIProviders.StartCodexLogin();
      codexWaiting = true;
      await Browser.OpenURL(url);
    } catch (error) {
      failure = errorText(error);
    } finally {
      lunaBusy = '';
    }
  }

  async function saveOpenCode() {
    if (!opencodeKey.trim()) return;
    lunaBusy = 'opencode';
    failure = '';
    try {
      const name = opencodeKind === 'opencode-go' ? 'OpenCode Go' : 'OpenCode Zen';
      await APIProviders.Save(
        new ProviderConfig({ kind: opencodeKind, name, maxSubagents: 4 }),
        opencodeKey.trim(),
      );
      opencodeKey = '';
      opencodeOpen = false;
      await loadLunaProfiles();
    } catch (error) {
      failure = errorText(error);
    } finally {
      lunaBusy = '';
    }
  }

  function connectForLuna(cliId: string, state: string | undefined) {
    if (cliId === 'codex') return void startCodexOAuth();
    if (cliId === 'opencode') return void (opencodeOpen = !opencodeOpen);
    if (cliId === 'agy' && state !== 'connected') {
      activateAfterLogin = 'agy';
      return connect('agy');
    }
    return void enableLunaBridge(cliId);
  }

  $effect(() => {
    if (section === 'clis') {
      void run(async () => {});
      void loadLunaProfiles();
      void loadInstallSpecs();
    }
  });

  onMount(() =>
    Events.On('codex.login', ({ data }) => {
      codexWaiting = false;
      if (data?.ok) {
        void loadLunaProfiles();
      } else if (data?.error) {
        failure = data.error;
      }
    }),
  );

  function show(id: string) {
    section = id;
    connecting = ''; // leaving a page ends its login
    installing = '';
    failure = '';
    codexWaiting = false;
  }
  const lunaKinds: Record<string, string> = {
    claude: 'Claude Code (-p, Experimental)',
    codex: 'OpenAI Codex (ChatGPT Plus/Pro)',
    opencode: 'OpenCode Zen / OpenCode Go',
    agy: 'Antigravity (-p, Experimental)',
  };

  function connect(id: string) {
    ended = false;
    installing = '';
    connecting = connecting === id ? '' : id;
  }
  function startInstall(id: string) {
    installDone = false;
    connecting = '';
    installing = installing === id ? '' : id;
  }
  function installEnded() {
    installDone = true;
    void run(async () => {});
    void check();
  }
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(copyTimer));

  async function copyInstall(id: string, command: string) {
    try {
      await navigator.clipboard.writeText(command);
      copiedId = id;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        if (copiedId === id) copiedId = '';
      }, 1800);
    } catch (error) {
      failure = errorText(error);
    }
  }
  function loginEnded() {
    ended = true;
    void check();
    if (activateAfterLogin) {
      const id = activateAfterLogin;
      activateAfterLogin = '';
      void enableLunaBridge(id);
    }
  }

  const preferences = $derived(app.preferences);
  const states = $derived(app.connections);
  const claude = $derived.by(() => {
    if (!preferences) return undefined;
    return preferences.claude.path && preferences.adapter.path ? states.claude : 'missing';
  });
  const prog = (id: string, found: { path: string; version: string } | undefined) => ({
    id,
    found,
    spec: !found?.path ? installFor(id) : undefined,
  });
  // The id of a CLI is also the name of its program.
  const clis = $derived([
    {
      id: 'claude',
      name: texts.claude,
      state: claude,
      programs: [
        prog('claude', preferences?.claude),
        prog('claude-agent-acp', preferences?.adapter),
      ],
    },
    {
      id: 'codex',
      name: 'Codex',
      state: states.codex,
      programs: [prog('codex', preferences?.codex), prog('codex-acp', preferences?.codexAdapter)],
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      state: states.openCode,
      programs: [prog('opencode', preferences?.openCode)],
    },
    {
      id: 'agy',
      name: 'Antigravity',
      state: states.antigravity,
      programs: [prog('agy', preferences?.antigravity)],
    },
  ]);
  const pages: Record<string, string> = {
    appearance: texts.appearance,
    notices: texts.notices,
    updates: texts.updatesSection,
    plugins: texts.plugins,
    browser: texts.browser,
    voice: texts.voice,
    clis: texts.clis,
    apiProviders: 'Provedores de API',
  };
  const title = $derived(pages[section] ?? texts.general);
  const themes = $derived([
    { value: '', name: 'Luna', detail: texts.themeLuna },
    ...themeList().map((t) => ({ ...t, detail: texts.themeFrom(t.plugin, !!t.image) })),
  ]);
  const colorModes = [
    { value: 'auto', name: texts.colorModeAuto, detail: texts.colorModeAutoDetail },
    { value: 'light', name: texts.colorModeLight, detail: texts.colorModeLightDetail },
    { value: 'dark', name: texts.colorModeDark, detail: texts.colorModeDarkDetail },
  ] as const;
  const detectedLanguageName = detectLocale() === 'en' ? texts.languageEn : texts.languagePt;
  const languages = [
    {
      value: 'auto',
      name: texts.languageAuto,
      detail: texts.languageAutoDetail(detectedLanguageName),
    },
    { value: 'pt-BR', name: texts.languagePt, detail: texts.languagePtDetail },
    { value: 'en', name: texts.languageEn, detail: texts.languageEnDetail },
  ] as const;
  const ways = [
    { value: 'chat', name: texts.openAsChat, detail: texts.openAsHint.chat, icon: 'chat' },
    { value: 'term', name: texts.openAsTerm, detail: texts.openAsHint.term, icon: 'terminal' },
  ] as const;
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
    <button aria-current={section === 'appearance'} onclick={() => show('appearance')}>
      {texts.appearance}
    </button>
    <button aria-current={section === 'notices'} onclick={() => show('notices')}>
      {texts.notices}
    </button>
    <button aria-current={section === 'updates'} onclick={() => show('updates')}>
      {texts.updatesSection}
    </button>
    <button aria-current={section === 'plugins'} onclick={() => show('plugins')}>
      {texts.plugins}
    </button>
    <button aria-current={section === 'browser'} onclick={() => show('browser')}>
      {texts.browser}
    </button>
    <button aria-current={section === 'voice'} onclick={() => show('voice')}>
      {texts.voice}
    </button>
    <button aria-current={section === 'clis'} onclick={() => show('clis')}>
      {texts.clis}
    </button>
    <button aria-current={section === 'apiProviders'} onclick={() => show('apiProviders')}>
      Provedores de API
    </button>
  </nav>

  <div class="pane">
    <header>
      <h3>{title}</h3>
      {#if section === 'browser' && found !== undefined}
        <span class={['state', found ? 'ok' : 'missing']}>
          {found ? texts.browserReady : texts.connection.missing}
        </span>
      {:else if section === 'voice' && voice.status}
        <span class={['state', voice.status.ready ? 'ok' : 'missing']}>
          {voice.status.downloading
            ? texts.voiceDownloading
            : voice.status.ready
              ? texts.voiceReady
              : texts.voiceNotInstalled}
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
      {#if section === 'apiProviders'}
        <APIProvidersPage />
      {:else if section === 'plugins'}
        <PluginsPage />
      {:else if section === 'browser'}
        <BrowserPage onfound={(value) => (found = value)} />
      {:else if section === 'voice'}
        <VoicePage />
      {:else if section === 'appearance'}
        <section>
          <h4>{texts.colorMode}</h4>
          <Choice
            label={texts.colorMode}
            value={themeMode}
            options={[...colorModes]}
            onpick={setThemeModeChoice}
          />
          <p class="note">{texts.colorModeHint}</p>
        </section>
        <section>
          <h4>{texts.theme}</h4>
          <Choice
            label={texts.theme}
            value={themes.some((t) => t.value === plugins.theme) ? plugins.theme : ''}
            options={themes}
            onpick={(value) => run(() => setTheme(value))}
          />
          <p class="note">{texts.themeHint}</p>
        </section>
        <section>
          <h4>{texts.fontSize}</h4>
          <div class="set">
            <b>{fontSize}px</b>
            <small>{texts.fontSizeHint}</small>
            <div class="font-actions">
              <button
                type="button"
                disabled={fontSize <= MIN_FONT_SIZE}
                onclick={() => setFontSize(fontSize - 1)}
              >
                −
              </button>
              <button
                type="button"
                disabled={fontSize >= MAX_FONT_SIZE}
                onclick={() => setFontSize(fontSize + 1)}
              >
                +
              </button>
              <button
                type="button"
                class="quiet"
                disabled={fontSize === DEFAULT_FONT_SIZE}
                onclick={() => setFontSize(DEFAULT_FONT_SIZE)}
              >
                {texts.fontReset}
              </button>
            </div>
          </div>
        </section>
        <section>
          <h4>{texts.fontFamily}</h4>
          <Choice
            label={texts.fontFamily}
            value={fontFamily}
            options={FONT_OPTIONS.map((f) => ({ value: f.value, name: f.label, detail: '' }))}
            onpick={setFontFamily}
          />
          <p class="note">{texts.fontFamilyHint}</p>
        </section>
      {:else if section === 'notices'}
        <section>
          <h4>{texts.notices}</h4>
          <div class="set">
            <b>{texts.systemNotices}</b>
            <small>{texts.systemNoticesHint}</small>
            <Switch
              label={texts.systemNotices}
              checked={app.notices}
              onclick={() => setNotices(!app.notices)}
            />
          </div>
          <div class="set">
            <b>{texts.notifySound}</b>
            <small>{texts.notifySoundHint}</small>
            <div class="sound-actions">
              <button type="button" onclick={() => playNoticeSound('done')}>
                {texts.notifySoundTest}
              </button>
              <Switch
                label={texts.notifySound}
                checked={app.notifySound}
                onclick={() => setNotifySound(!app.notifySound)}
              />
            </div>
          </div>
          <div class="set">
            <b>Card flutuante de etapas</b>
            <small>Exibir o card de etapas e pedir ao agente que as publique.</small>
            <Switch
              label="Card flutuante de etapas"
              checked={app.autoShowSteps}
              onclick={() => setAutoShowSteps(!app.autoShowSteps)}
            />
          </div>
          <div class="set">
            <b>Card flutuante de alterações</b>
            <small>
              Exibir automaticamente o card de alterações quando houver arquivos modificados.
            </small>
            <Switch
              label="Card flutuante de alterações"
              checked={app.autoShowChanges}
              onclick={() => setAutoShowChanges(!app.autoShowChanges)}
            />
          </div>
        </section>
      {:else if section === 'updates'}
        <LunaVersion onupdate={() => dialog.close()} />
      {:else if section === 'clis'}
        <div class="cli-intro">
          <p class="note">{texts.cliModeIntro}</p>
          <button type="button" onclick={() => show('apiProviders')}>
            {texts.openApiProviders}
          </button>
        </div>
        {#each clis as item (item.id)}
          <section class="cli-card">
            <div class="cli-head">
              <h4>{item.name}</h4>
              <span class={['dot', item.state]} aria-hidden="true"></span>
              <span class={['state', item.state]}>{label(item.state)}</span>
            </div>
            <div class="mode-block">
              <span class="mode-tag">{texts.cliOfficialMode}</span>
              {#if item.state === 'missing'}
                <p class="note">{texts.installNote(item.name)}</p>
              {:else if item.id === 'claude'}
                <div class="set">
                  <b>{texts.account}</b>
                  <small>
                    {texts.claudeLoginNote}
                    {#if item.state === 'disconnected'}{texts.runClaudeLogin}{/if}
                  </small>
                </div>
              {:else}
                <div class="set">
                  <b>{texts.account}</b>
                  <small>{texts.loginNote(item.id)}</small>
                  <button disabled={!item.state} onclick={() => connect(item.id)}>
                    {connecting !== item.id
                      ? item.state === 'connected'
                        ? texts.reconnect
                        : texts.connect
                      : ended
                        ? texts.close
                        : texts.cancel}
                  </button>
                </div>
                {#if connecting === item.id}
                  {#key item.id}
                    {#await import('./LoginTerminal.svelte') then { default: LoginTerminal }}
                      <LoginTerminal program={item.id} onexit={loginEnded} />
                    {/await}
                  {/key}
                {/if}
              {/if}
              <div class="cli-programs">
                {#each item.programs as program (program.id)}
                  <div class="set">
                    <b>{program.id}</b>
                    <small>
                      {program.found?.path || texts.notFound}{#if program.found?.version}
                        , {program.found.version}
                      {/if}
                    </small>
                    <div class="program-actions">
                      {#if program.spec?.command}
                        <button type="button" onclick={() => startInstall(program.id)}>
                          {installing === program.id
                            ? installDone
                              ? texts.close
                              : texts.cancel
                            : texts.install}
                        </button>
                        <button
                          type="button"
                          class="quiet"
                          title={program.spec.command}
                          onclick={() => copyInstall(program.id, program.spec!.command)}
                        >
                          {copiedId === program.id ? texts.commandCopied : texts.copyCommand}
                        </button>
                      {/if}
                      {#if program.spec?.url}
                        <button
                          type="button"
                          class="quiet"
                          onclick={() => void Browser.OpenURL(program.spec!.url)}
                        >
                          {texts.downloadPage}
                        </button>
                      {/if}
                      <button type="button" onclick={() => pick(program.id)}>{texts.choose}</button>
                    </div>
                  </div>
                  {#if installing === program.id}
                    {#key program.id}
                      {#await import('./LoginTerminal.svelte') then { default: LoginTerminal }}
                        <LoginTerminal program={program.id} mode="install" onexit={installEnded} />
                      {/await}
                    {/key}
                  {/if}
                {/each}
              </div>
            </div>
            {#if lunaKinds[item.id]}
              {@render lunaBlock(item.id, item.state, lunaProfileFor(item.id))}
            {/if}
          </section>
        {/each}
        {#snippet lunaBlock(
          cliId: string,
          state: string | undefined,
          prof: ProviderConfig | undefined,
        )}
          <div class="mode-block luna-mode">
            <div class="mode-head">
              <span class="mode-tag luna">{texts.cliLunaMode}</span>
              {#if prof}
                <span class="dot connected" aria-hidden="true"></span>
                <span class="state connected">Ativo</span>
              {/if}
            </div>
            <div class="set">
              <small>
                {#if prof}
                  Ativo como "{prof.name}" no motor da Luna.
                {:else if cliId === 'codex'}
                  Faça login OAuth com sua conta ChatGPT Plus/Pro direto aqui (salvo no cofre).
                {:else if cliId === 'opencode'}
                  Cole sua OPENCODE_API_KEY para usar Zen ou Go direto no motor da Luna.
                {:else}
                  Usa sua assinatura já conectada na CLI, direto no motor da Luna.
                {/if}
              </small>
              {#if prof}
                <button
                  type="button"
                  disabled={lunaBusy === cliId}
                  onclick={() => disableLunaProfile(cliId)}
                >
                  Desativar
                </button>
              {:else}
                <button
                  type="button"
                  disabled={lunaBusy === cliId || (cliId === 'claude' && state === 'missing')}
                  onclick={() => connectForLuna(cliId, state)}
                >
                  {cliId === 'codex'
                    ? 'Conectar com ChatGPT'
                    : cliId === 'opencode'
                      ? opencodeOpen
                        ? 'Fechar'
                        : 'Conectar com chave'
                      : state === 'connected'
                        ? 'Ativar no motor da Luna'
                        : 'Conectar e ativar'}
                </button>
              {/if}
            </div>
            {#if cliId === 'codex' && codexWaiting && !prof}
              <div class="inline-login">
                <small>Conclua o login no navegador e clique em atualizar.</small>
                <button type="button" onclick={() => loadLunaProfiles()}>Atualizar status</button>
              </div>
            {/if}
            {#if cliId === 'opencode' && opencodeOpen && !prof}
              <div class="inline-login">
                <select bind:value={opencodeKind}>
                  <option value="opencode-go">OpenCode Go</option>
                  <option value="opencode-zen">OpenCode Zen</option>
                </select>
                <input
                  type="password"
                  placeholder="OPENCODE_API_KEY"
                  bind:value={opencodeKey}
                  autocomplete="off"
                />
                <button
                  type="button"
                  disabled={!opencodeKey.trim() || lunaBusy === 'opencode'}
                  onclick={() => saveOpenCode()}
                >
                  Salvar
                </button>
              </div>
            {/if}
          </div>
        {/snippet}
      {:else}
        <section>
          <h4>{texts.language}</h4>
          <Choice
            label={texts.language}
            value={languagePref}
            options={[...languages]}
            onpick={setLanguageChoice}
          />
          <p class="note">{texts.languageHint}</p>
        </section>
        <section>
          <h4>{texts.openAs}</h4>
          <Choice label={texts.openAs} value={app.openAs} options={[...ways]} onpick={setOpenAs} />
          <p class="note">{texts.forNewSessions}</p>
        </section>
        <section>
          <h4>{texts.questionTitle}</h4>
          <div class="set">
            <b>{texts.planAutoImplement}</b>
            <small>{texts.planAutoImplementHint}</small>
            <Switch
              label={texts.planAutoImplement}
              checked={app.planAutoImplement}
              onclick={() => setPlanAutoImplement(!app.planAutoImplement)}
            />
          </div>
        </section>
        <section>
          <div class="set">
            <b>{texts.editorPath}</b>
            <small>{preferences?.editor.path || texts.notFound}</small>
            <button onclick={() => pick('editor')}>{texts.choose}</button>
          </div>
          <div class="set">
            <b>{texts.onboardingTitle}</b>
            <small>{texts.onboardingHint}</small>
            <button
              type="button"
              onclick={() => {
                app.settingsOpen = false;
                app.onboardingOpen = true;
              }}
            >
              {texts.onboardingReopen}
            </button>
          </div>
        </section>
      {/if}
    </div>
  </div>
</dialog>

<style>
  .settings {
    width: 860px;
    max-width: 95vw;
    height: 600px;
    max-height: 92vh;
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
    padding: 18px 10px;
    overflow: auto;
    background: var(--canvas);
  }
  nav h2 {
    padding: 0 8px;
    margin-bottom: 12px;
  }
  nav button {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: flex-start;
    padding: 0 12px;
    color: var(--muted);
    font-weight: 400;
    background: transparent;
  }
  nav button[aria-current='true'] {
    color: var(--text);
    font-weight: 600;
    background: var(--raise);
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
  .set button {
    grid-column: 2;
    grid-row: 1 / span 2;
    min-width: 96px;
  }
  .set :global([role='switch']) {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
  .sound-actions,
  .font-actions,
  .program-actions {
    grid-column: 2;
    grid-row: 1 / span 2;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
  }
  .sound-actions button,
  .font-actions button,
  .program-actions button {
    min-width: auto;
  }
  .cli-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
  }
  .cli-head h4 {
    margin: 0;
  }
  .cli-head .dot {
    margin-left: 0;
  }
  .cli-intro {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    margin-bottom: 12px;
    background: var(--raise);
    border-radius: 10px;
  }
  .cli-intro .note {
    margin: 0;
  }
  .mode-block {
    margin-top: 8px;
    padding: 10px 12px;
    background: var(--raise);
    border-radius: 10px;
  }
  .mode-block.luna-mode {
    border: 1px dashed var(--line);
    background: transparent;
  }
  .mode-tag {
    display: inline-block;
    margin-bottom: 6px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    background: var(--surface);
    border-radius: 999px;
  }
  .mode-tag.luna {
    color: var(--accent);
  }
  .mode-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .mode-head .dot {
    margin-left: 0;
  }
  .inline-login {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
  }
  .inline-login input {
    flex: 1;
    min-width: 180px;
  }
  .cli-programs {
    margin-top: 12px;
  }
  .failure {
    margin-bottom: 8px;
    color: var(--error);
  }
</style>
