// Mockup: a interface real da Luna com dados de exemplo (specs/threads-de-worktree.md).
// Cenas: ?cena=antes | rodando (padrão) | depois
const now = Math.floor(Date.now() / 1000);
const projects = [{ id: 'p1', name: 'minha-loja', path: '/home/dev/minha-loja', createdAt: now, missing: false, icon: '' }];
const s = (id, title, branch, status, ago) => ({ id, projectId: 'p1', agentId: 'claude', title, branch, baseCommit: 'abc', worktree: branch ? '/w/' + id : projects[0].path, status, allowAll: true, createdAt: now - ago, updatedAt: now - ago, pinnedAt: 0, archivedAt: 0 });
const scene = new URLSearchParams(location.search).get('cena') || 'rodando';
const main = s('main', 'Login com Google e ajustes', '', 'idle', 60);
const kids = [s('t1', 'Login com OAuth', 'feat/login-oauth', 'running', 50), s('t2', 'Corrigir timeout da API', 'fix/timeout-api', 'waiting_approval', 40), s('t3', 'Documentar o login', 'docs/guia-login', 'idle', 30)];
const sessions = scene === 'antes' ? [main] : scene === 'depois' ? [main, ...kids.slice(1)] : [main, ...kids];
kids.forEach((k) => (k.parentId = 'main'));
let seq = 0;
const item = (type, text) => ({ seq: ++seq, rev: seq, at: now, type, text });
const request = 'Adiciona login com Google, corrige o timeout da API e documenta o login.';
const history = (id) => id === 'main'
  ? (scene === 'antes' ? [] : [item('user', request), item('message', 'Dividi o pedido em 3 tarefas e criei uma worktree para cada:\n\n- `feat/login-oauth`: login com Google\n- `fix/timeout-api`: timeout da API\n- `docs/guia-login`: documentação (começa depois do merge do login)'), ...(scene === 'depois' ? [item('user', 'Pode fazer o merge do login.'), item('message', 'Merge do PR #61 feito. Apaguei a worktree e as branches de `feat/login-oauth`. A documentação começou agora.')] : [])])
  : [item('user', 'Adiciona login com Google.'), item('message', 'Implementando o fluxo OAuth em `internal/auth/`.')];
const commands = scene === 'antes' ? [] : [
  { name: 'login-oauth', description: 'Falar direto com a tarefa: Login com OAuth' },
  { name: 'timeout-api', description: 'Falar direto com a tarefa: Corrigir timeout da API' },
  { name: 'guia-login', description: 'Falar direto com a tarefa: Documentar o login' },
];
const program = { path: '/usr/bin/x', found: true, version: '1.0' };
const data = {
  'Projects.List': () => projects,
  'Sessions.List': () => sessions,
  'Sessions.Commands': (_, id) => (id === 'main' ? commands : []),
  'Sessions.Branches': () => ({ current: 'main', branches: ['main'] }),
  'Sessions.HistoryPage': (id) => ({ items: history(id), hasMore: false, more: false }),
  'Sessions.Options': () => ({ models: [{ id: 'sonnet', name: 'Sonnet 5.6' }], model: 'sonnet', efforts: [{ id: 'medium', name: 'medium' }], effort: 'medium' }),
  'Sessions.MergedSessions': () => ({}),
  'Sessions.Inspect': () => ({ canIsolate: true, canUndo: true, needsCommit: false }),
  'Settings.Get': () => ({ lunaReady: true, claude: program, adapter: program, editor: program, codex: program, codexAdapter: program, openCode: program, antigravity: program }),
  'Settings.Connections': () => ({ claude: 'ok' }),
  'Window.Choices': () => ({ agent: 'claude', allowAll: true, tab: 'diff' }),
  'Window.Layout': () => ({ left: false, right: true, width: 420, hidePlan: false }),
  'Window.OpenAs': () => 'chat',
  'Window.PlanAutoImplement': () => true,
  'Plugins.List': () => [{ id: 'worktree-por-conversa', name: 'Worktree por conversa', enabled: true, hooks: ['prompt'], tools: [] }],
  'Plugins.Safe': () => false,
};
const service = (name) => new Proxy({}, { get: (_, method) => (...args) => Promise.resolve(data[name + '.' + method]?.(...args) ?? null) });
export const APIProviders = service('APIProviders'), Browser = service('Browser'), Notifier = service('Notifier'), Plugins = service('Plugins'), Projects = service('Projects'), Self = service('Self'), Sessions = service('Sessions'), Settings = service('Settings'), Updates = service('Updates'), Usage = service('Usage'), Window = service('Window');
