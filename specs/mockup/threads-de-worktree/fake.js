// Mockup: a interface real da Luna com dados de exemplo (specs/threads-de-worktree.md).
// Cenas: ?cena=antes | conversa | rodando (padrão) | depois
const now = Math.floor(Date.now() / 1000);
const projects = [
  {
    id: 'p1',
    name: 'minha-loja',
    path: '/home/dev/minha-loja',
    createdAt: now,
    missing: false,
    icon: '',
  },
];
const s = (id, title, branch, status, ago) => ({
  id,
  projectId: 'p1',
  agentId: 'claude',
  title,
  branch,
  baseCommit: 'abc',
  worktree: branch ? '/w/' + id : projects[0].path,
  status,
  allowAll: true,
  createdAt: now - ago,
  updatedAt: now - ago,
  pinnedAt: 0,
  archivedAt: 0,
});
const scene = new URLSearchParams(location.search).get('cena') || 'rodando';
const main = s('main', 'Login com Google', 'feat/login-google', 'idle', 60);
const kids = [
  s('t1', 'Corrigir timeout da API', 'fix/timeout-api', 'running', 50),
  s('t2', 'Documentar o login', 'docs/guia-login', 'idle', 30),
  s('t3', 'Testes do carrinho', 'test/carrinho', 'idle', 20),
];
kids.forEach((k) => (k.parentId = 'main'));
const sessions =
  scene === 'antes'
    ? []
    : scene === 'conversa'
      ? [main]
      : scene === 'depois'
        ? [main, ...kids.slice(1)]
        : [main, ...kids];
const states = { t1: scene === 'depois' ? '' : 'trabalhando', t2: 'pronta', t3: 'sem alterações' };
// Só do mockup: o estado na barra e a conversa sem a lista de threads.
const style = document.createElement('style');
style.textContent =
  '.wt-threads-list{display:none!important}.mock-state{margin-left:auto;opacity:.6;font-size:11px;white-space:nowrap}.mock-state ~ .age,.row:has(.mock-state) .age{display:none}';
document.head.append(style);
let checked = false;
new MutationObserver(() => {
  // Na cena "antes", o botão Worktree já vem marcado.
  const toggle = document.querySelector('.chip.tree input:not(:disabled)');
  if (toggle && !checked && scene === 'antes') {
    checked = true;
    setTimeout(() => document.querySelector('.chip.tree input')?.click(), 1500);
  }
  for (const el of document.querySelectorAll('.title')) {
    const k = kids.find((k) => k.title === el.textContent.trim());
    if (k && states[k.id] && !el.nextElementSibling?.classList.contains('mock-state'))
      el.insertAdjacentHTML('afterend', `<span class="mock-state">${states[k.id]}</span>`);
  }
}).observe(document.body, { childList: true, subtree: true, attributes: true });
let seq = 0;
const item = (type, text) => ({ seq: ++seq, rev: seq, at: now, type, text });
const first = [
  item('user', 'Adiciona login com Google.'),
  item(
    'message',
    'Criei a branch `feat/login-google` numa worktree própria e implementei o fluxo OAuth em `internal/auth/`.',
  ),
];
const split = [
  item(
    'user',
    'Agora faz em paralelo: o timeout da API, a documentação do login e os testes do carrinho.',
  ),
  item(
    'message',
    'Criei 3 threads, cada uma com sua branch: `fix/timeout-api`, `docs/guia-login` e `test/carrinho`.',
  ),
];
const merged = [
  item('user', 'Pode fazer o merge do timeout.'),
  item('message', 'Merge do PR #61 feito. Apaguei a worktree e as branches de `fix/timeout-api`.'),
];
const history = (id) =>
  id !== 'main'
    ? []
    : [...first, ...(scene === 'conversa' ? [] : split), ...(scene === 'depois' ? merged : [])];
const program = { path: '/usr/bin/x', found: true, version: '1.0' };
const data = {
  'Projects.List': () => projects,
  'Sessions.List': () => sessions,
  'Sessions.Branches': () => ({ current: 'main', branches: ['main'] }),
  'Sessions.HistoryPage': (id) => ({ items: history(id), hasMore: false, more: false }),
  'Sessions.Options': () => ({
    models: [{ id: 'sonnet', name: 'Sonnet 5.6' }],
    model: 'sonnet',
    efforts: [{ id: 'medium', name: 'medium' }],
    effort: 'medium',
  }),
  'Sessions.MergedSessions': () => ({}),
  'Sessions.Inspect': () => ({ canIsolate: true, canUndo: true, needsCommit: false }),
  'Settings.Get': () => ({
    lunaReady: true,
    claude: program,
    adapter: program,
    editor: program,
    codex: program,
    codexAdapter: program,
    openCode: program,
    antigravity: program,
  }),
  'Settings.Connections': () => ({ claude: 'ok' }),
  'Window.Choices': () => ({ agent: 'claude', allowAll: true, tab: 'diff' }),
  'Window.Layout': () => ({ left: false, right: true, width: 420, hidePlan: false }),
  'Window.OpenAs': () => 'chat',
  'Window.PlanAutoImplement': () => true,
  'Plugins.List': () => [
    {
      id: 'worktree-por-conversa',
      name: 'Worktree por conversa',
      enabled: true,
      hooks: ['prompt'],
      tools: [],
    },
  ],
  'Plugins.Safe': () => false,
  'Window.Panes': () => ({ keys: [], focus: 0 }),
  'Window.Notices': () => ({}),
  'Updates.Check': () => ({}),
  'Plugins.Theme': () => '',
  'Sessions.PrepSetup': () => ({
    prep: { files: ['.env'], command: 'pnpm install' },
    ignored: ['.env'],
    suggestion: 'pnpm install',
  }),
  'Plugins.DriverList': () => [],
  'Plugins.Load': () => [],
  'Self.Build': () => ({ version: '0.0.0', dev: false }),
  'Usage.Programs': () => [],
};
const service = (name) =>
  new Proxy(
    {},
    {
      get:
        (_, method) =>
        (...args) =>
          Promise.resolve(data[name + '.' + method]?.(...args) ?? null),
    },
  );
export const APIProviders = service('APIProviders'),
  Browser = service('Browser'),
  Notifier = service('Notifier'),
  Plugins = service('Plugins'),
  Projects = service('Projects'),
  Self = service('Self'),
  Sessions = service('Sessions'),
  Settings = service('Settings'),
  Updates = service('Updates'),
  Usage = service('Usage'),
  Window = service('Window');
