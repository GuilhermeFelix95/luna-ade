// Mockup: a interface real da Luna com dados de exemplo (specs/ui.md, Luna Visuals).
// Cenas: ?cena=antes | depois (padrão)
const after = new URLSearchParams(location.search).get('cena') !== 'antes';
const now = Math.floor(Date.now() / 1000);
const projects = ['minha-loja', 'blog'].map((name, i) => ({
  id: 'p' + i,
  name,
  path: '/home/dev/' + name,
  createdAt: now,
  missing: false,
  icon: '',
}));
const s = (id, project, title, status) => ({
  id,
  projectId: project,
  agentId: 'claude',
  title,
  branch: '',
  baseCommit: 'abc',
  worktree: '/home/dev/x',
  status,
  allowAll: true,
  createdAt: now,
  updatedAt: now,
  pinnedAt: 0,
  archivedAt: 0,
  parentId: '',
});
const sessions = [
  s('a', 'p0', 'Jogo da velha', 'idle'),
  s('b', 'p0', 'Login com Google', 'running'),
  s('c', 'p0', 'Corrigir timeout', 'waiting_approval'),
  s('d', 'p1', 'Tema escuro', 'idle'),
];
const site = location.origin + '/demo.html';
const summary =
  'Feito: tabuleiro em desktop e celular\nDecisões: coluna única, foco no tabuleiro\nEm aberto: aprovar para criar os arquivos';
let seq = 0;
const item = (type, text) => ({ seq: ++seq, rev: seq, at: now, type, text });
const items = [
  item('user', 'Cria um jogo da velha e me mostra rodando.'),
  item(
    'message',
    `O app está rodando em ${site} e também em \`${site}\`. Clique com o botão direito no endereço.\n\n` +
      (after ? summary.replaceAll('\n', '  \n') : '```\n' + summary + '\n```'),
  ),
];

if (after) {
  const style = document.createElement('style');
  style.textContent = `
    .visual form input, .visual form button[aria-label="Abrir página"] { display: none !important; }
    .visual form { justify-content: flex-end; }
  `;
  document.head.append(style);
}
const program = { path: '/usr/bin/x', found: true, version: '1.0' };
const data = {
  'Projects.List': () => projects,
  'Sessions.List': () => sessions,
  'Sessions.Branches': () => ({ current: 'main', branches: ['main'] }),
  'Sessions.HistoryPage': (id) => ({ items: id === 'a' ? items : [], hasMore: false, more: false }),
  'Sessions.Options': () => ({
    models: [{ id: 'sonnet', name: 'Sonnet 5.6' }],
    model: 'sonnet',
    efforts: [],
    effort: '',
  }),
  'Sessions.MergedSessions': () => ({}),
  'Sessions.Inspect': () => ({ canIsolate: true, canUndo: true, needsCommit: false }),
  'Sessions.VisualLocalPort': () => true,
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
  'Window.Choices': () => ({ agent: 'claude', allowAll: true, tab: 'visuals' }),
  'Window.Layout': () => ({ left: true, right: true, width: 420, hidePlan: true }),
  'Window.OpenAs': () => 'chat',
  'Window.Panes': () => ({ keys: [], focus: 0 }),
  'Window.PlanAutoImplement': () => true,
  'Plugins.List': () => [],
  'Plugins.Safe': () => false,
  'Plugins.Theme': () => '',
  'Plugins.DriverList': () => [],
  'Plugins.Load': () => [],
  'Self.Build': () => ({ version: '0.0.0', dev: false }),
  'Updates.Check': () => ({}),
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
