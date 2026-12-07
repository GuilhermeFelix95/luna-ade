const params = new URLSearchParams(location.search);
const initialTheme = params.get("theme") ?? document.body.dataset.boardTheme;
const initialView = params.get("view") ?? document.body.dataset.boardView;
const state = {
  theme: initialTheme === "light" ? "light" : "dark",
  view: ["home", "session", "states"].includes(initialView) ? initialView : "home",
  permission: "pending",
};

const paths = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  arrow: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  folder: '<path d="M3 7V5h6l2 2h10v12H3V7Z"/>',
  file: '<path d="M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6m-6 4h6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  settings:
    '<path d="m9 3-.7 2.2-2 .9-2.1-.5L2.5 8.5 4 10.3v2.4l-1.5 1.8L4.2 18l2.1-.5 2 .9L9 21h6l.7-2.6 2-.9 2.1.5 1.7-3.5-1.5-1.8v-2.4l1.5-1.8-1.7-2.9-2.1.5-2-.9L15 3H9Z"/><circle cx="12" cy="12" r="3"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="M12 8v5m0 3h.01"/>',
  terminal: '<path d="m5 7 5 5-5 5m8 0h6"/>',
  branch:
    '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="6" r="2"/><path d="M6 7v10m0-5c8 0 12 0 12-4"/>',
  minus: '<path d="M5 12h14"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  computer: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
};
function icon(name) {
  if (name === "moon")
    return '<svg aria-hidden="true" viewBox="0 0 700 700" fill="currentColor"><path d="M452 44C277 44 131 175 117 350C102 525 233 656 408 656C525 656 627 598 685 496C642 540 569 569 496 569C335 569 219 452 219 306C219 190 277 102 365 58C394 44 423 44 452 44Z"/></svg>';
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.file}</svg>`;
}
function button(label, action, className = "outline-button") {
  return `<button class="${className}" data-action="${action}">${label}</button>`;
}
function reviewBar() {
  return `<nav class="review" aria-label="Controles do protótipo">
    <span class="review-title">LUNA / GTA VI</span><span class="review-note">Proposta de tema · antes da implementação</span><span class="spacer"></span>
    <div class="review-group" aria-label="Tela">${[
      ["home", "Inicial"],
      ["session", "Sessão"],
      ["states", "Estados"],
    ]
      .map(
        ([value, label]) =>
          `<button data-view="${value}" aria-pressed="${state.view === value}">${label}</button>`,
      )
      .join("")}</div>
    <div class="review-group" aria-label="Modo de cor">${[
      ["dark", "Escuro"],
      ["light", "Claro"],
    ]
      .map(
        ([value, label]) =>
          `<button data-theme="${value}" aria-pressed="${state.theme === value}">${label}</button>`,
      )
      .join("")}</div>
  </nav>`;
}
function sidebar() {
  const sessions = [
    ["Fluxo de recuperação de senha", "running", "agora"],
    ["Refatorar autenticação e preservar sessões existentes", "success", "18 min"],
    ["Revisar integrações do checkout", "waiting", "1 h"],
  ];
  return `<aside class="sidebar" aria-label="Projetos e sessões">
    <div class="sidebar-head"><span>Área de trabalho</span><span class="spacer"></span><button class="icon-button" aria-label="Recolher sidebar" data-action="preview">${icon("sidebar")}</button></div>
    <nav class="nav">
      <button class="nav-button ${state.view === "home" ? "selected" : ""}" data-view="home">${icon("plus")}Nova sessão<small>Ctrl N</small></button>
      <button class="nav-button" data-action="preview">${icon("folder")}Abrir projeto</button>
      <button class="nav-button" data-action="preview">${icon("clock")}Agendamentos</button>
    </nav>
    <div class="sidebar-label">Sessões recentes</div>
    <div class="session-list">
      <div class="project">${icon("down")}${icon("folder")}luna-ade</div>
      ${sessions.map(([title, status, time], index) => `<button class="session ${index === 0 && state.view === "session" ? "selected" : ""}" data-view="session" title="${title}"><span class="status-dot ${status}"></span><span class="session-title">${title}</span><time>${time}</time></button>`).join("")}
      <div class="project">${icon("down")}${icon("folder")}studio-portfolio</div>
      <button class="session" data-view="session" title="Ajustar navegação do portfólio e acessibilidade"><span class="status-dot success"></span><span class="session-title">Ajustar navegação do portfólio e acessibilidade</span><time>ontem</time></button>
      <button class="session" data-view="session"><span class="status-dot"></span><span class="session-title">Explorar uma nova direção</span><time>ontem</time></button>
    </div>
    <div class="sidebar-bottom"><span class="avatar">${icon("moon")}</span><span>Guilherme<small>Este computador</small></span><span class="spacer"></span><button class="icon-button" aria-label="Ver aparência do tema" data-view="states">${icon("settings")}</button></div>
  </aside>`;
}
function composer() {
  return `<section class="composer-region" aria-label="Nova mensagem">
    <div class="composer"><textarea aria-label="Mensagem ao agente" rows="2" placeholder="${state.view === "home" ? "Descreva o que você quer construir…" : "Envie uma mensagem para continuar…"}"></textarea>
      <div class="composer-row"><button class="icon-button" aria-label="Adicionar anexo" data-action="preview">${icon("plus")}</button>
        <button class="chip" data-action="preview">${icon("shield")}Pedir permissão${icon("down")}</button>
        <button class="chip" data-action="preview">Codex${icon("down")}</button>
        <button class="chip" data-action="preview">Esforço médio${icon("down")}</button>
        <span class="spacer"></span><button class="send" aria-label="Enviar mensagem" data-action="send">${icon("arrow")}</button>
      </div>
    </div>
    <div class="composer-meta">${icon("computer")}Local<span>·</span>${icon("folder")}luna-ade<span>·</span>${icon("branch")}main<span class="spacer"></span><span>Enter para enviar</span></div>
  </section>`;
}
function home() {
  return `<main class="workspace">
    <header class="workspace-header"><strong>Nova sessão</strong><span class="spacer"></span><span class="tag">GTA VI EDITION</span><button class="icon-button" aria-label="Ver estados do tema" data-view="states">${icon("sun")}</button></header>
    <section class="home-content"><div class="roman" aria-hidden="true">VI</div><div class="hero-brand">${icon("moon")}<span>Luna</span></div>
      <div class="hero-edition">GTA VI EDITION</div><h1>O que vamos construir hoje?</h1><p>Uma ideia. Um projeto. O seu próximo passo.</p>
      <div class="quick-actions">${button(`${icon("folder")}Abrir uma pasta`, "preview")}${button(`${icon("branch")}Continuar projeto`, "session")}</div>
    </section>${composer()}</main>`;
}
function permissionCard() {
  if (state.permission !== "pending")
    return `<div class="alert ${state.permission === "allowed" ? "success" : "warning"}" role="status">${icon("check")}${state.permission === "allowed" ? "Comando autorizado neste protótipo." : "Comando negado neste protótipo."}</div>`;
  return `<div class="permission"><div class="permission-top">${icon("shield")}Permissão necessária<small>Aguardando aprovação</small></div><code>npm run test -- password-recovery</code><div class="permission-actions">${button("Negar", "deny")}${button("Permitir", "allow", "primary-button")}</div></div>`;
}
function session() {
  return `<main class="workspace active">
    <header class="workspace-header"><strong>Fluxo de recuperação de senha</strong><span class="sub">luna-ade</span><span class="spacer"></span><span class="tag">+28 −4</span><button class="icon-button" aria-label="Ver arquivos" data-action="preview">${icon("file")}</button></header>
    <section class="conversation" aria-label="Conversa"><div class="conversation-inner">
      <div class="user-message">Adicione recuperação de senha sem alterar o login existente. Mantenha os estados de erro e carregamento.</div>
      <div><div class="assistant-name">${icon("moon")}Codex<span class="status-dot running"></span></div><p class="assistant-text">Vou preservar o fluxo atual e adicionar a recuperação em uma rota separada. Primeiro, vou conferir o serviço de autenticação e os componentes do formulário.</p></div>
      <div class="tool-row"><span class="check">${icon("check")}</span>Leu 3 arquivos<span class="spacer"></span><code>auth / forms</code></div>
      <div class="edit-card"><div class="edit-heading">${icon("file")}src/auth/recover-password.ts<span class="spacer"></span><span class="plus">+28</span>${icon("chevron")}</div><div class="code-lines"><div class="code-line"><span class="line-number">12</span>  export async function recoverPassword(email) {</div><div class="code-line add"><span class="line-number">13</span>+   await auth.sendRecoveryLink(email);</div><div class="code-line add"><span class="line-number">14</span>+   return { status: "email-sent" };</div><div class="code-line"><span class="line-number">15</span>  }</div></div></div>
      <p class="assistant-text">O link de recuperação já usa o serviço existente. Vou validar o envio e a mensagem para e-mails não cadastrados.</p>
      ${permissionCard()}
    </div></section>${composer()}</main>
    <aside class="inspector" aria-label="Arquivos e terminal"><div class="inspector-header"><button class="panel-tab selected" data-action="preview">Arquivos</button><button class="panel-tab" data-action="preview">Terminal</button><span class="spacer"></span><button class="icon-button" data-action="preview" aria-label="Fechar painel">${icon("close")}</button></div>
      <div class="file-list"><div class="file-row">${icon("down")}${icon("folder")}src / auth</div><div class="file-row selected">${icon("file")}recover-password.ts<span class="plus">+28</span></div><div class="file-row">${icon("file")}login.ts</div><div class="file-row">${icon("file")}recovery.test.ts<span class="plus">+16</span></div></div>
      <div class="panel-label">ALTERAÇÕES · 2 ARQUIVOS</div><div class="code-lines"><div class="code-line"><span class="line-number">01</span>describe("password recovery", () =&gt; {</div><div class="code-line add"><span class="line-number">02</span>+ it("sends a recovery link");</div><div class="code-line add"><span class="line-number">03</span>+ it("handles invalid email");</div><div class="code-line"><span class="line-number">04</span>});</div></div>
      <div class="panel-label">${icon("terminal")} TERMINAL</div><div class="terminal">luna-ade / main<br><br>$ npm run typecheck<br><span class="success">✓ Tipos verificados</span><br><br><span class="success">Nenhum erro encontrado.</span><br><br>$ <span>▏</span></div>
    </aside>`;
}
function states() {
  return `<main class="workspace active"><header class="workspace-header"><strong>Aparência · GTA VI</strong><span class="sub">Componentes e estados</span><span class="spacer"></span><span class="tag">${state.theme === "dark" ? "ESCURO" : "CLARO"}</span></header>
    <section class="states-content"><div class="states-grid">
      <article class="state-card"><h2>Paleta · um tema, dois modos</h2><div class="state-row"><span class="swatch"><i style="background:var(--color-surface)"></i>Fundo</span><span class="swatch"><i style="background:var(--color-panel)"></i>Superfície</span><span class="swatch"><i style="background:var(--color-primary)"></i>Ação</span></div><p>O cenário aparece nas áreas livres. Conteúdo, código e controles recebem superfícies legíveis.</p><div class="state-row">${button(`${icon("check")}GTA VI`, "preview")}${button(state.theme === "dark" ? "Escuro" : "Claro", "toggle-theme")}</div></article>
      <article class="state-card"><h2>Ação principal · sem mudar de tamanho</h2><div class="state-row"><button class="primary-button">Normal</button><button class="primary-button forced-hover">Hover</button><button class="primary-button forced-pressed">Pressionado</button></div><div class="state-row"><button class="primary-button forced-focus">Foco</button><button class="primary-button" disabled>Indisponível</button><button class="primary-button loading-button" aria-label="Carregando"><span>Carregando</span><i class="spinner"></i></button></div></article>
      <article class="state-card"><h2>Erro, espera e conclusão</h2><div class="alert error">Falha ao conectar ao daemon.<button data-action="retry">Tentar novamente</button></div><br><div class="alert warning">${icon("shield")}Aguardando sua permissão.</div><br><div class="alert success">${icon("check")}Alterações validadas.</div></article>
      <article class="state-card"><h2>Carregamento e conteúdo longo</h2><div class="skeleton"></div><div class="skeleton short"></div><button class="session selected" title="Refatorar autenticação e preservar todas as sessões existentes no workspace"><span class="status-dot running"></span><span class="session-title">Refatorar autenticação e preservar todas as sessões existentes no workspace</span><time>agora</time></button><p>Títulos truncados preservam o texto completo no tooltip. Reduzir movimento desativa a animação de carregamento.</p></article>
      <article class="state-card"><h2>Campos e navegação</h2><button class="session"><span class="status-dot"></span>Normal</button><button class="session selected"><span class="status-dot waiting"></span>Selecionado · aguardando</button><div class="composer"><textarea aria-label="Exemplo de campo" rows="2" placeholder="Seu próximo projeto começa aqui…"></textarea></div></article>
      <article class="state-card"><h2>Permissão · contexto antes da ação</h2>${permissionCard()}<p>Sucesso, espera e erro usam texto e ícone, além da cor.</p></article>
    </div></section></main>`;
}
function render() {
  document.documentElement.dataset.theme = state.theme;
  const mainContent = { home, session, states }[state.view]();
  document.querySelector("#root").innerHTML =
    `${reviewBar()}<div class="shell"><header class="windowbar">${icon("moon")}<span class="wordmark">Luna</span><span class="edition">GTA VI Edition</span><div class="window-actions"><button aria-label="Minimizar janela" data-action="preview">${icon("minus")}</button><button aria-label="Maximizar janela" data-action="preview">${icon("square")}</button><button aria-label="Fechar janela" data-action="preview">${icon("close")}</button></div></header><div class="layout">${sidebar()}${mainContent}</div><footer class="bottom-bar"><span class="edition-label">GTA VI Edition</span><span>·</span><span>${state.theme === "dark" ? "Escuro" : "Claro"}</span><span class="spacer"></span><span>Este computador</span><span>·</span><span>Luna Desktop</span></footer></div>`;
  const next = new URL(location.href);
  next.searchParams.set("theme", state.theme);
  next.searchParams.set("view", state.view);
  history.replaceState(null, "", next);
  const conversation = document.querySelector(".conversation");
  if (conversation) conversation.scrollTop = conversation.scrollHeight;
}
function toast(message) {
  document.querySelector(".toast")?.remove();
  const element = document.createElement("div");
  element.className = "toast";
  element.setAttribute("role", "status");
  element.textContent = message;
  document.body.append(element);
  setTimeout(() => element.remove(), 2800);
}
document.addEventListener("click", (event) => {
  const element = event.target.closest("button");
  if (!element || element.disabled) return;
  if (element.dataset.view) {
    state.view = element.dataset.view;
    render();
    return;
  }
  if (element.dataset.theme) {
    state.theme = element.dataset.theme;
    render();
    return;
  }
  const action = element.dataset.action;
  if (action === "allow" || action === "deny") {
    state.permission = action === "allow" ? "allowed" : "denied";
    render();
    return;
  }
  if (action === "toggle-theme") {
    state.theme = state.theme === "dark" ? "light" : "dark";
    render();
    return;
  }
  if (action === "session" || action === "send") {
    state.view = "session";
    state.permission = "pending";
    render();
    if (action === "send") toast("Conversa de demonstração. Nenhuma tarefa real foi iniciada.");
    return;
  }
  toast(
    action === "retry"
      ? "Exemplo de recuperação. O protótipo não se conecta ao daemon."
      : "Prévia visual. Esta ação estará disponível no aplicativo.",
  );
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && event.target.matches("textarea")) {
    event.preventDefault();
    state.view = "session";
    render();
    toast("Conversa de demonstração. Nenhuma tarefa real foi iniciada.");
  }
});
render();
