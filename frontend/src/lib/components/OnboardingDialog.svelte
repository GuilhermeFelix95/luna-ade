<script lang="ts">
  import { tick } from 'svelte';
  import { Plugins, Updates, Window } from '../../../bindings/luna/internal/app';
  import type { Update } from '../../../bindings/luna/internal/services';
  import panther from '../pantera.svg';
  import {
    buildOnboardingClis,
    markOnboardingDone,
    onboardingSummary,
    pickDefaultCli,
    type OnboardingCli,
  } from '../onboarding.ts';
  import { app, attemptBackground, loadPreferences } from '../state.svelte.ts';
  import { loadPlugins } from '../plugins/plugins.svelte.ts';

  let { open = false, onclose }: { open: boolean; onclose: () => void } = $props();

  let dialog = $state<HTMLDialogElement>();
  let step = $state<1 | 2 | 3>(1);
  let scanning = $state(false);
  let updates = $state<Update[]>([]);
  let updatingId = $state('');
  let actionError = $state('');
  let defaultCli = $state('');
  let allowAll = $state(false);
  let worktree = $state(false);
  let hasWorktreePlugin = $state(false);
  let autoUpdate = $state(true);
  let saving = $state(false);

  const clis = $derived(buildOnboardingClis(app.preferences, updates));
  const readyCount = $derived(clis.filter((c) => c.status !== 'missing').length);
  const defaultName = $derived(clis.find((c) => c.id === defaultCli)?.name ?? '');
  const summaryText = $derived(onboardingSummary(defaultName, allowAll, worktree, autoUpdate));

  $effect(() => {
    const el = dialog;
    if (!el) return;
    if (open && !el.open) {
      step = 1;
      actionError = '';
      allowAll = app.choices.allowAll;
      defaultCli = pickDefaultCli(clis, app.choices.agent);
      el.showModal();
      void hydrate();
    } else if (!open && el.open) {
      el.close();
    }
  });

  async function hydrate() {
    await attemptBackground(async () => {
      await loadPreferences();
      const [auto, pluginList] = await Promise.all([
        Updates.AutoUpdate().catch(() => true),
        Plugins.List().catch(() => []),
      ]);
      autoUpdate = auto;
      const wt = pluginList.find((p) => p.id === 'worktree-por-conversa');
      hasWorktreePlugin = !!wt;
      worktree = !!wt?.enabled;
      defaultCli = pickDefaultCli(buildOnboardingClis(app.preferences, updates), app.choices.agent);
    });
  }

  async function rescan() {
    if (scanning) return;
    scanning = true;
    actionError = '';
    try {
      await loadPreferences();
      updates = (await Updates.Check()) ?? [];
      defaultCli = pickDefaultCli(buildOnboardingClis(app.preferences, updates), defaultCli);
    } catch (error) {
      actionError = error instanceof Error ? error.message : String(error);
    } finally {
      scanning = false;
    }
  }

  function go(target: 1 | 2 | 3) {
    step = target;
    actionError = '';
    if (target === 2 && !scanning) {
      void rescan();
    }
  }

  function pickCli(cli: OnboardingCli) {
    if (cli.status === 'missing' || updatingId === cli.id) return;
    defaultCli = cli.id;
  }

  async function updateCli(event: MouseEvent, cli: OnboardingCli) {
    event.stopPropagation();
    if (!cli.updateProgram || updatingId) return;
    updatingId = cli.id;
    actionError = '';
    try {
      await Updates.Run(cli.updateProgram);
      await loadPreferences();
      updates = updates.filter((u) => u.program !== cli.updateProgram);
    } catch (error) {
      actionError = error instanceof Error ? error.message : String(error);
    } finally {
      updatingId = '';
    }
  }

  function openCliSettings(event: MouseEvent) {
    event.stopPropagation();
    markOnboardingDone();
    app.settingsSection = 'clis';
    app.settingsOpen = true;
    onclose();
  }

  function skip() {
    markOnboardingDone();
    onclose();
  }

  async function finish() {
    if (saving) return;
    saving = true;
    actionError = '';
    try {
      const chosenAgent = defaultCli || app.choices.agent;
      app.choices = { agent: chosenAgent, allowAll };
      await Window.SetChoices({ agent: chosenAgent, allowAll, tab: app.panelTab });
      await Updates.SetAutoUpdate(autoUpdate);
      if (hasWorktreePlugin) {
        await Plugins.SetEnabled('worktree-por-conversa', worktree).catch(() =>
          Plugins.SetOfficialEnabled('worktree-por-conversa', worktree),
        );
        await loadPlugins();
      }
      markOnboardingDone();
      await tick();
      onclose();
    } catch (error) {
      actionError = error instanceof Error ? error.message : String(error);
    } finally {
      saving = false;
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      skip();
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="onboarding"
  aria-label="Configuração inicial da Luna"
  oncancel={(e) => {
    e.preventDefault();
    skip();
  }}
  onkeydown={handleKeydown}
>
  <header class="top">
    <div class="brand-mini">
      <img src={panther} alt="" width="24" height="24" />
      <span>Luna</span>
    </div>

    <nav class="stepper" aria-label="Etapas do onboarding">
      <button
        type="button"
        class={['step-pill', { active: step === 1, done: step > 1 }]}
        onclick={() => go(1)}
      >
        <span class="num">1</span><span class="lbl">Boas-vindas</span>
      </button>
      <span class="step-line" aria-hidden="true"></span>
      <button
        type="button"
        class={['step-pill', { active: step === 2, done: step > 2 }]}
        onclick={() => go(2)}
      >
        <span class="num">2</span><span class="lbl">CLIs</span>
      </button>
      <span class="step-line" aria-hidden="true"></span>
      <button type="button" class={['step-pill', { active: step === 3 }]} onclick={() => go(3)}>
        <span class="num">3</span><span class="lbl">Preferências</span>
      </button>
    </nav>
  </header>

  <main class="stage">
    {#if actionError}
      <div class="inline-error" role="alert">{actionError}</div>
    {/if}

    {#if step === 1}
      <section class="pane welcome">
        <div class="halo">
          <img src={panther} alt="Mascote Luna" width="88" height="88" />
        </div>
        <div>
          <h1>Bem-vindo à Luna</h1>
          <p class="lead">
            Seu ambiente leve para orquestrar agentes de código em paralelo, revisar diffs e
            trabalhar sem ruído. Vamos preparar tudo em 3 passos rápidos.
          </p>
        </div>
        <div class="pillars">
          <div class="pillar">
            <div class="pillar-icon">
              <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
              </svg>
            </div>
            <h3>Sessões em paralelo</h3>
            <p>Rode Claude, Codex, OpenCode ou Antigravity lado a lado no mesmo projeto.</p>
          </div>
          <div class="pillar">
            <div class="pillar-icon moon">
              <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 9h11v11H9zM15 5H4v11h1" />
              </svg>
            </div>
            <h3>Worktrees isolados</h3>
            <p>Cada conversa pode trabalhar numa cópia git própria sem misturar alterações.</p>
          </div>
          <div class="pillar">
            <div class="pillar-icon green">
              <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" />
              </svg>
            </div>
            <h3>CLIs sempre em dia</h3>
            <p>Detecção automática das ferramentas instaladas e das versões mais recentes.</p>
          </div>
        </div>
      </section>
    {:else if step === 2}
      <section class="pane">
        <div class="section-head">
          <div>
            <h2>CLIs detectadas no sistema</h2>
            <p>Escolha a CLI padrão ou atualize as que já estão instaladas.</p>
          </div>
          <div class="scan-status">
            <span class={['scan-dot', { scanning }]}></span>
            <span>
              {#if scanning}
                Verificando CLIs…
              {:else if readyCount === 0}
                Nenhuma CLI encontrada
              {:else}
                {readyCount} de {clis.length} prontas
              {/if}
            </span>
            <button
              type="button"
              class="btn quiet icon"
              title="Verificar novamente"
              aria-label="Verificar novamente"
              disabled={scanning}
              onclick={rescan}
            >
              <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" />
              </svg>
            </button>
          </div>
        </div>

        <div class="cli-list">
          {#each clis as cli (cli.id)}
            {const isSelected = $derived(cli.id === defaultCli && cli.status !== 'missing')}
            {const isUpdating = $derived(updatingId === cli.id)}
            <div class={['cli-card', { selected: isSelected, missing: cli.status === 'missing' }]}>
              <button
                type="button"
                class="cli-pick"
                disabled={cli.status === 'missing' || isUpdating}
                onclick={() => pickCli(cli)}
              >
                <span class="cli-avatar">{cli.code}</span>
                <span class="cli-meta">
                  <span class="cli-top">
                    <span class="cli-name">{cli.name}</span>
                    {#if isUpdating}
                      <span class="badge update">Atualizando…</span>
                    {:else if cli.status === 'ready'}
                      <span class="badge ready">
                        Instalada{cli.version ? ` · v${cli.version}` : ''}
                      </span>
                    {:else if cli.status === 'update'}
                      <span class="badge update">v{cli.version} → v{cli.latest}</span>
                    {:else}
                      <span class="badge muted">Não encontrada</span>
                    {/if}
                    {#if isSelected}
                      <span class="badge default">Padrão</span>
                    {/if}
                  </span>
                  <span class="cli-sub">
                    {#if cli.status === 'missing'}
                      <span>Disponível para instalação rápida em Configurações › CLIs</span>
                    {:else}
                      <code>{cli.bin}</code>
                      <span>·</span>
                      <span>{cli.adapter}</span>
                    {/if}
                  </span>
                </span>
              </button>
              <div class="cli-actions">
                {#if isUpdating}
                  <button type="button" class="btn sm" disabled>…</button>
                {:else if cli.status === 'missing'}
                  <button type="button" class="btn sm" onclick={openCliSettings}>Instalar</button>
                {:else if cli.status === 'update'}
                  <button type="button" class="btn sm" onclick={(e) => updateCli(e, cli)}>
                    Atualizar
                  </button>
                {:else if isSelected}
                  <span class="badge default">Selecionada</span>
                {:else}
                  <button
                    type="button"
                    class="btn quiet sm"
                    onclick={(e) => {
                      e.stopPropagation();
                      pickCli(cli);
                    }}
                  >
                    Usar padrão
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      </section>
    {:else}
      <section class="pane">
        <div class="section-head">
          <div>
            <h2>Preferências rápidas</h2>
            <p>
              Ajuste como a Luna inicia novas conversas. Você pode mudar tudo depois em
              Configurações.
            </p>
          </div>
        </div>

        <div class="prefs">
          <div class="pref-row">
            <div class="pref-info">
              <div class="pref-icon">
                <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6zM9 12l2 2 4-4" />
                </svg>
              </div>
              <div>
                <h3>Permissão padrão</h3>
                <p>
                  Defina se os agentes pedem aprovação antes de editar arquivos e rodar comandos.
                </p>
              </div>
            </div>
            <div class="seg" role="radiogroup" aria-label="Permissão padrão">
              <button
                type="button"
                class={{ active: !allowAll }}
                aria-checked={!allowAll}
                role="radio"
                onclick={() => (allowAll = false)}
              >
                <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6zM9 12l2 2 4-4" />
                </svg>
                Pedir
              </button>
              <button
                type="button"
                class={{ active: allowAll, danger: allowAll }}
                aria-checked={allowAll}
                role="radio"
                onclick={() => (allowAll = true)}
              >
                <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M13 3L5 14h6l-1 7 8-11h-6z" />
                </svg>
                Permitir tudo
              </button>
            </div>
          </div>

          <div class="pref-row">
            <div class="pref-info">
              <div class="pref-icon">
                <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 9h11v11H9zM15 5H4v11h1" />
                </svg>
              </div>
              <div>
                <h3>Worktree por conversa</h3>
                <p>
                  {#if hasWorktreePlugin}
                    Ativar o plugin “Worktree por conversa” para manter sua branch limpa em projetos
                    Git.
                  {:else}
                    Instale o plugin “Worktree por conversa” em Configurações › Plugins para isolar
                    conversas.
                  {/if}
                </p>
              </div>
            </div>
            <button
              type="button"
              class="switch"
              role="switch"
              aria-label="Worktree por conversa"
              aria-checked={worktree}
              disabled={!hasWorktreePlugin}
              onclick={() => (worktree = !worktree)}
            ></button>
          </div>

          <div class="pref-row">
            <div class="pref-info">
              <div class="pref-icon">
                <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" />
                </svg>
              </div>
              <div>
                <h3>Atualizar CLIs automaticamente</h3>
                <p>
                  Verificar periodicamente novas versões das CLIs e adaptadores ACP em segundo
                  plano.
                </p>
              </div>
            </div>
            <button
              type="button"
              class="switch"
              role="switch"
              aria-label="Atualizar CLIs automaticamente"
              aria-checked={autoUpdate}
              onclick={() => (autoUpdate = !autoUpdate)}
            ></button>
          </div>
        </div>

        <div class="ready-summary">
          <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12l5 5 9-10" />
          </svg>
          <span>{summaryText}</span>
        </div>
      </section>
    {/if}
  </main>

  <footer class="foot">
    <div>
      {#if step > 1}
        <button type="button" class="btn quiet" onclick={() => go((step - 1) as 1 | 2)}>
          ← Voltar
        </button>
      {/if}
    </div>
    <div class="foot-right">
      {#if step < 3}
        <button type="button" class="btn quiet" onclick={skip}>Pular por agora</button>
        <button type="button" class="btn primary" onclick={() => go((step + 1) as 2 | 3)}>
          {step === 1 ? 'Começar →' : 'Continuar →'}
        </button>
      {:else}
        <button type="button" class="btn primary" disabled={saving} onclick={finish}>
          {saving ? 'Salvando…' : 'Abrir a Luna'}
        </button>
      {/if}
    </div>
  </footer>
</dialog>

<style>
  dialog.onboarding {
    width: min(740px, 95vw);
    min-height: 560px;
    max-height: 92vh;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 24px;
    background: var(--surface);
    color: var(--text);
    box-shadow:
      var(--shadow),
      inset 0 1px 0 color-mix(in srgb, #ffffff 6%, transparent);
    overflow: hidden;
  }
  dialog.onboarding[open] {
    display: flex;
    flex-direction: column;
  }
  dialog.onboarding::backdrop {
    background: color-mix(in srgb, var(--canvas) 72%, rgba(0, 0, 0, 0.55));
    backdrop-filter: blur(8px);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 20px 28px 16px;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  }
  .brand-mini {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 600;
    font-size: 14px;
    letter-spacing: -0.01em;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .step-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 12px 5px 7px;
    border-radius: 999px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    transition: all 180ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .step-pill:hover {
    color: var(--text);
    background: var(--raise);
  }
  .step-pill .num {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 11px;
    font-weight: 600;
    background: var(--raise);
    color: var(--muted);
  }
  .step-pill.active {
    background: var(--raise);
    border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
    color: var(--text);
  }
  .step-pill.active .num {
    background: var(--accent);
    color: var(--on-accent);
  }
  .step-pill.done {
    color: var(--text);
  }
  .step-pill.done .num {
    background: var(--add-bg);
    color: var(--add);
  }
  .step-line {
    width: 18px;
    height: 1px;
    background: var(--line);
  }
  .stage {
    flex: 1;
    padding: 28px 36px 24px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    overflow: auto;
  }
  .inline-error {
    margin-bottom: 14px;
    padding: 10px 14px;
    border-radius: 12px;
    background: var(--del-bg);
    color: var(--error);
    font-size: 12.5px;
  }
  .pane {
    display: flex;
    flex-direction: column;
    animation: fadeSlide 240ms cubic-bezier(0.22, 1.04, 0.36, 1) both;
  }
  @keyframes fadeSlide {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  .welcome {
    align-items: center;
    text-align: center;
    gap: 20px;
  }
  .halo {
    position: relative;
    width: 108px;
    height: 108px;
    display: grid;
    place-items: center;
  }
  .halo::before {
    content: '';
    position: absolute;
    inset: -8px;
    border-radius: 50%;
    background: radial-gradient(
      circle,
      color-mix(in srgb, var(--accent) 28%, transparent),
      transparent 68%
    );
    animation: pulseHalo 4.5s ease-in-out infinite;
  }
  @keyframes pulseHalo {
    0%,
    100% {
      transform: scale(0.96);
      opacity: 0.7;
    }
    50% {
      transform: scale(1.06);
      opacity: 1;
    }
  }
  .halo img {
    position: relative;
    filter: drop-shadow(0 12px 24px rgba(0, 0, 0, 0.35));
  }
  .welcome h1 {
    font-size: 28px;
    font-weight: 650;
    letter-spacing: -0.03em;
    line-height: 1.2;
    margin: 0;
  }
  .welcome p.lead {
    max-width: 470px;
    color: var(--muted);
    font-size: 14.5px;
    margin: 8px auto 0;
  }
  .pillars {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
    width: 100%;
    margin-top: 8px;
    text-align: left;
  }
  .pillar {
    padding: 16px;
    border-radius: 16px;
    background: var(--raise);
    border: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 8px;
    transition:
      border-color 180ms ease,
      transform 180ms ease;
  }
  .pillar:hover {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
    transform: translateY(-2px);
  }
  .pillar-icon {
    width: 32px;
    height: 32px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    display: grid;
    place-items: center;
  }
  .pillar-icon.moon {
    background: var(--moon-bg);
    color: var(--moon);
  }
  .pillar-icon.green {
    background: var(--add-bg);
    color: var(--add);
  }
  .pillar h3 {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
  }
  .pillar p {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted);
    line-height: 1.45;
  }
  .section-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 18px;
  }
  .section-head h2 {
    margin: 0;
    font-size: 21px;
    font-weight: 650;
    letter-spacing: -0.02em;
  }
  .section-head p {
    margin: 3px 0 0;
    color: var(--muted);
    font-size: 13.5px;
  }
  .scan-status {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 12.5px;
    color: var(--muted);
    white-space: nowrap;
  }
  .scan-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--add);
    box-shadow: 0 0 0 3px var(--add-bg);
  }
  .scan-dot.scanning {
    background: var(--moon);
    box-shadow: 0 0 0 3px var(--moon-bg);
    animation: blink 1s ease-in-out infinite;
  }
  @keyframes blink {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.35;
    }
  }
  .cli-list {
    display: grid;
    gap: 10px;
  }
  .cli-card {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 16px;
    border-radius: 16px;
    background: var(--raise);
    border: 1px solid var(--line);
    transition: all 180ms ease;
  }
  .cli-pick {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .cli-pick:disabled {
    cursor: default;
  }
  .cli-card:hover:not(.missing) {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  }
  .cli-card.selected {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 7%, var(--raise));
  }
  .cli-card.missing {
    cursor: default;
    opacity: 0.88;
  }
  .cli-avatar {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--surface);
    border: 1px solid var(--line);
    display: grid;
    place-items: center;
    font-weight: 700;
    font-size: 14px;
    color: var(--text);
    flex: none;
  }
  .cli-card.selected .cli-avatar {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    color: var(--accent);
  }
  .cli-meta {
    flex: 1;
    min-width: 0;
  }
  .cli-top {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .cli-name {
    font-weight: 600;
    font-size: 14px;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 500;
  }
  .badge.ready {
    background: var(--add-bg);
    color: var(--add);
  }
  .badge.update {
    background: var(--moon-bg);
    color: var(--moon);
  }
  .badge.default {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
  }
  .badge.muted {
    background: color-mix(in srgb, var(--muted) 14%, transparent);
    color: var(--muted);
  }
  .cli-sub {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 3px;
    font-size: 12px;
    color: var(--muted);
    overflow: hidden;
  }
  .cli-sub code {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 11.5px;
    color: color-mix(in srgb, var(--text) 72%, var(--muted));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cli-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }
  .prefs {
    display: grid;
    gap: 12px;
  }
  .pref-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding: 16px 18px;
    border-radius: 16px;
    background: var(--raise);
    border: 1px solid var(--line);
  }
  .pref-info {
    display: flex;
    align-items: flex-start;
    gap: 13px;
  }
  .pref-icon {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--accent);
    display: grid;
    place-items: center;
    flex: none;
    margin-top: 1px;
  }
  .pref-info h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .pref-info p {
    margin: 2px 0 0;
    font-size: 12.5px;
    color: var(--muted);
  }
  .seg {
    display: inline-flex;
    padding: 3px;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--line);
    flex: none;
  }
  .seg button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    transition: all 180ms ease;
    white-space: nowrap;
  }
  .seg button.active {
    background: var(--raise);
    color: var(--accent);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
  }
  .seg button.active.danger {
    background: var(--del-bg);
    color: var(--error);
  }
  .switch {
    position: relative;
    width: 44px;
    height: 24px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--surface);
    cursor: pointer;
    flex: none;
    transition:
      background 180ms ease,
      border-color 180ms ease;
  }
  .switch:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--muted);
    transition:
      transform 280ms cubic-bezier(0.34, 1.24, 0.64, 1),
      background 180ms ease;
  }
  .switch[aria-checked='true'] {
    background: var(--accent);
    border-color: var(--accent);
  }
  .switch[aria-checked='true']::after {
    transform: translateX(20px);
    background: var(--on-accent);
  }
  .ready-summary {
    margin-top: 16px;
    padding: 12px 16px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--accent) 8%, var(--surface));
    border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--line));
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    color: var(--text);
  }
  .ready-summary .ico {
    color: var(--accent);
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 28px 20px;
    border-top: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
    background: color-mix(in srgb, var(--canvas) 30%, var(--surface));
  }
  .foot-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 36px;
    padding: 0 16px;
    border-radius: 11px;
    border: 1px solid var(--line);
    background: var(--raise);
    color: var(--text);
    font: inherit;
    font-weight: 500;
    cursor: pointer;
    transition: all 180ms ease;
  }
  .btn:hover:not(:disabled) {
    filter: brightness(1.08);
  }
  .btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .btn.quiet {
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }
  .btn.quiet:hover:not(:disabled) {
    color: var(--text);
    background: var(--raise);
  }
  .btn.primary {
    border-color: transparent;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
    padding: 0 20px;
  }
  .btn.sm {
    min-height: 30px;
    padding: 0 12px;
    font-size: 12.5px;
    border-radius: 9px;
  }
  .btn.icon {
    width: 30px;
    min-height: 30px;
    padding: 0;
    border-radius: 9px;
  }
  svg.ico {
    width: 16px;
    height: 16px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @media (max-width: 680px) {
    .pillars {
      grid-template-columns: 1fr;
    }
    .step-pill .lbl {
      display: none;
    }
    .pref-row {
      flex-direction: column;
      align-items: flex-start;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pane,
    .halo::before,
    .scan-dot.scanning {
      animation: none !important;
    }
  }
</style>
