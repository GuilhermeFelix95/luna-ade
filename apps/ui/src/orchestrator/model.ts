import type { AgentModelDefinition, ProviderSnapshotEntry } from "@getluna/protocol/agent-types";
import { filterSelectableModels } from "@/provider-selection/model-catalog";

export type OrchestratorEffort = "low" | "medium" | "high";

export const BUILTIN_ROLE_ORDER = [
  "researcher",
  "architect",
  "planner",
  "executor",
  "reviewer",
  "qa",
  "security",
  "debugger",
  "ui_designer",
  "database",
] as const;

export type BuiltInOrchestratorRoleId = (typeof BUILTIN_ROLE_ORDER)[number];
export type OrchestratorRoleId = BuiltInOrchestratorRoleId | (string & {});

export interface OrchestratorModelTarget {
  provider: string;
  modelId: string | null;
}

/** A skill only this role's worker receives, as instructions placed in its system prompt. */
export interface OrchestratorRoleSkill {
  name: string;
  instructions: string;
}

export interface OrchestratorRoleConfig {
  id: string;
  enabled: boolean;
  provider: string;
  modelId: string | null;
  effort: OrchestratorEffort;
  customPrompt?: string;
  skills?: OrchestratorRoleSkill[];
}

export type OrchestratorReviewCycles = 1 | 2 | 3;

export interface OrchestratorConfig {
  coordinator: OrchestratorModelTarget & {
    effort: OrchestratorEffort;
    customPrompt?: string;
  };
  roles: Record<string, OrchestratorRoleConfig>;
  approvePlanBeforeExecute: boolean;
  maxReviewCycles: OrchestratorReviewCycles;
}

export interface OrchestratorPreset {
  id: string;
  name: string;
  description?: string;
  builtIn?: boolean;
  config: OrchestratorConfig;
}

export interface OrchestratorRoleMeta {
  id: string;
  name: string;
  tag: string;
  description: string;
  defaultEnabled: boolean;
  defaultEffort: OrchestratorEffort;
  preferredTier: "fast" | "balanced" | "deep";
  responsibility: string;
  isCustom?: boolean;
}

export const ORCHESTRATOR_ROLES_META: Record<BuiltInOrchestratorRoleId, OrchestratorRoleMeta> = {
  researcher: {
    id: "researcher",
    name: "Pesquisador",
    tag: "fatos",
    description: "Levanta fatos em documentação oficial e no código, com fonte",
    defaultEnabled: false,
    defaultEffort: "low",
    preferredTier: "fast",
    responsibility:
      "Levantar fatos em documentação oficial e no código existente, sem opinar. Recebe: uma pergunta objetiva. Devolve: fatos com fonte e data, e o que não foi encontrado. Pronto quando: nenhuma afirmação está sem fonte.",
  },
  architect: {
    id: "architect",
    name: "Arquiteto",
    tag: "estrutura",
    description: "Decide estrutura e fronteiras de módulos antes de codar",
    defaultEnabled: false,
    defaultEffort: "high",
    preferredTier: "deep",
    responsibility:
      "Decidir estrutura, interfaces e fronteiras de módulo antes da implementação, sem escrever código. Recebe: plano e código atual. Devolve: decisão, alternativas descartadas e o motivo. Pronto quando: a decisão não conflita com as specs do projeto.",
  },
  planner: {
    id: "planner",
    name: "Planejador",
    tag: "plano",
    description: "Divide o objetivo em etapas verificáveis",
    defaultEnabled: true,
    defaultEffort: "high",
    preferredTier: "deep",
    responsibility:
      "Dividir o objetivo em etapas atômicas com dependências explícitas. Recebe: objetivo e restrições. Devolve: etapas com dependências, arquivos-alvo e critério de aceite. Pronto quando: cada etapa cabe em um worker e tem como ser verificada.",
  },
  executor: {
    id: "executor",
    name: "Executor",
    tag: "código",
    description: "Implementa uma etapa nos arquivos-alvo",
    defaultEnabled: true,
    defaultEffort: "medium",
    preferredTier: "balanced",
    responsibility:
      "Implementar apenas a etapa atribuída, com a menor mudança possível. Recebe: etapa e arquivos-alvo. Devolve: resumo da mudança e arquivos tocados. Pronto quando: a mudança é mínima e fica só nos arquivos-alvo.",
  },
  reviewer: {
    id: "reviewer",
    name: "Revisor",
    tag: "diff",
    description: "Revisa o diff contra o plano",
    defaultEnabled: true,
    defaultEffort: "medium",
    preferredTier: "balanced",
    responsibility:
      "Revisar exclusivamente o diff contra o plano, em busca de bugs, regressões e desvios. Recebe: diff e plano. Devolve: achados com arquivo e linha, por gravidade. Pronto quando: cada achado é reproduzível ou tem citação.",
  },
  qa: {
    id: "qa",
    name: "Testador",
    tag: "testes",
    description: "Escreve e roda os testes da etapa",
    defaultEnabled: true,
    defaultEffort: "low",
    preferredTier: "fast",
    responsibility:
      "Escrever e rodar os testes da etapa e reportar só o que se reproduz. Recebe: etapa e diff. Devolve: comandos rodados, resultado e falhas reproduzíveis. Pronto quando: o teste novo falha sem a mudança e passa com ela.",
  },
  security: {
    id: "security",
    name: "Segurança",
    tag: "auditoria",
    description: "Audita o diff: autenticação, injeção, segredos e permissões",
    defaultEnabled: false,
    defaultEffort: "medium",
    preferredTier: "balanced",
    responsibility:
      "Auditar o diff em busca de falhas de autenticação, injeção, vazamento de segredos e permissões indevidas. Recebe: diff. Devolve: falhas encontradas, cada uma com cenário de exploração. Pronto quando: nenhuma falha é citada sem um cenário concreto.",
  },
  debugger: {
    id: "debugger",
    name: "Depurador",
    tag: "causa raiz",
    description: "Isola a causa raiz depois de falhas repetidas",
    defaultEnabled: false,
    defaultEffort: "high",
    preferredTier: "deep",
    responsibility:
      "Isolar a causa raiz mínima quando a mesma falha se repete, sem refatorações paralelas. Recebe: falha e logs. Devolve: teste que reproduz, causa e correção mínima. Pronto quando: a causa está comprovada, não suposta.",
  },
  ui_designer: {
    id: "ui_designer",
    name: "Interface",
    tag: "interface",
    description: "Cuida de hierarquia, estados e tokens do design",
    defaultEnabled: false,
    defaultEffort: "medium",
    preferredTier: "balanced",
    responsibility:
      "Revisar ou ajustar layout, estados de carregamento, vazio e erro, e fidelidade aos tokens de design. Recebe: tela e docs/design.md. Devolve: ajustes feitos e estados que faltavam. Pronto quando: existe mockup aprovado antes de implementar.",
  },
  database: {
    id: "database",
    name: "Dados",
    tag: "dados",
    description: "Revisa modelagem, queries e migrações",
    defaultEnabled: false,
    defaultEffort: "high",
    preferredTier: "deep",
    responsibility:
      "Validar modelagem, queries, índices, transações e compatibilidade dos dados. Recebe: esquema e diff. Devolve: riscos de integridade, índices e bloqueios. Pronto quando: cada risco vem com a consulta ou o caso que o mostra.",
  },
};

export interface CliModelOption {
  key: string;
  provider: string;
  providerLabel: string;
  modelId: string | null;
  modelLabel: string;
  displayLabel: string;
}

export interface CliProviderOption {
  provider: string;
  label: string;
  models: CliModelOption[];
}

export function cliModelKey(provider: string, modelId: string | null): string {
  return `${provider}::${modelId ?? ""}`;
}

export function resolveAvailableCliProviders(
  entries: readonly ProviderSnapshotEntry[] | undefined,
): CliProviderOption[] {
  const providers: CliProviderOption[] = [];
  for (const entry of entries ?? []) {
    if (!entry.enabled || entry.status === "unavailable" || entry.status === "error") {
      continue;
    }
    const providerLabel = entry.label?.trim() || entry.provider;
    const rawModels = filterSelectableModels(entry.models ?? []) ?? [];
    const models: CliModelOption[] =
      rawModels.length === 0
        ? [
            {
              key: cliModelKey(entry.provider, null),
              provider: entry.provider,
              providerLabel,
              modelId: null,
              modelLabel: "Padrão da CLI",
              displayLabel: `${providerLabel} · Padrão`,
            },
          ]
        : rawModels.map((model) => {
            const modelLabel = model.label?.trim() || model.id;
            return {
              key: cliModelKey(entry.provider, model.id),
              provider: entry.provider,
              providerLabel,
              modelId: model.id,
              modelLabel,
              displayLabel: `${providerLabel} · ${modelLabel}`,
            };
          });
    providers.push({
      provider: entry.provider,
      label: providerLabel,
      models,
    });
  }
  return providers;
}

export function resolveAvailableCliModels(
  entries: readonly ProviderSnapshotEntry[] | undefined,
): CliModelOption[] {
  return resolveAvailableCliProviders(entries).flatMap((group) => group.models);
}

export function pickPreferredModelForProvider(
  providers: readonly CliProviderOption[],
  providerId: string,
  tier: "fast" | "balanced" | "deep",
): string | null {
  const group = providers.find((p) => p.provider === providerId) ?? providers[0];
  if (!group || group.models.length === 0) return null;
  const patterns: Record<"fast" | "balanced" | "deep", RegExp[]> = {
    fast: [/flash/i, /haiku/i, /mini/i, /lite/i, /hydrogen/i],
    balanced: [/sonnet/i, /gpt-5/i, /codex/i, /neon/i, /pro/i],
    deep: [/opus/i, /pro/i, /gpt-5/i, /sonnet/i],
  };
  for (const pattern of patterns[tier]) {
    const match = group.models.find((m) => pattern.test(`${m.modelId ?? ""} ${m.modelLabel}`));
    if (match) return match.modelId;
  }
  return group.models[0].modelId;
}

function pickPreferredModelForTier(
  options: readonly CliModelOption[],
  tier: "fast" | "balanced" | "deep",
): OrchestratorModelTarget {
  if (options.length === 0) {
    return { provider: "claude", modelId: null };
  }
  const patterns: Record<"fast" | "balanced" | "deep", RegExp[]> = {
    fast: [/flash/i, /haiku/i, /mini/i, /lite/i, /hydrogen/i],
    balanced: [/sonnet/i, /gpt-5/i, /codex/i, /neon/i, /pro/i],
    deep: [/opus/i, /pro/i, /gpt-5/i, /sonnet/i],
  };
  for (const pattern of patterns[tier]) {
    const match = options.find((opt) => pattern.test(`${opt.modelId ?? ""} ${opt.modelLabel}`));
    if (match) {
      return { provider: match.provider, modelId: match.modelId };
    }
  }
  return { provider: options[0].provider, modelId: options[0].modelId };
}

export function getAllRoleMetas(
  customRoles: readonly OrchestratorRoleMeta[] = [],
): OrchestratorRoleMeta[] {
  const builtIn = BUILTIN_ROLE_ORDER.map((id) => ORCHESTRATOR_ROLES_META[id]);
  return [...builtIn, ...customRoles];
}

export function getRoleMetaById(
  roleId: string,
  customRoles: readonly OrchestratorRoleMeta[] = [],
): OrchestratorRoleMeta | undefined {
  if (Object.prototype.hasOwnProperty.call(ORCHESTRATOR_ROLES_META, roleId)) {
    return ORCHESTRATOR_ROLES_META[roleId as BuiltInOrchestratorRoleId];
  }
  return customRoles.find((r) => r.id === roleId);
}

export function buildDefaultOrchestratorConfig(
  entries: readonly ProviderSnapshotEntry[] | undefined,
  customRoles: readonly OrchestratorRoleMeta[] = [],
): OrchestratorConfig {
  const options = resolveAvailableCliModels(entries);
  const coordTarget = pickPreferredModelForTier(options, "balanced");
  const roles: Record<string, OrchestratorRoleConfig> = {};
  for (const meta of getAllRoleMetas(customRoles)) {
    const target = pickPreferredModelForTier(options, meta.preferredTier);
    roles[meta.id] = {
      id: meta.id,
      enabled: meta.defaultEnabled,
      provider: target.provider,
      modelId: target.modelId,
      effort: meta.defaultEffort,
    };
  }
  return {
    coordinator: {
      provider: coordTarget.provider,
      modelId: coordTarget.modelId,
      effort: "medium",
    },
    roles,
    approvePlanBeforeExecute: true,
    maxReviewCycles: 2,
  };
}

function withRoleOverrides(
  base: OrchestratorConfig,
  overrides: {
    coordinatorEffort?: OrchestratorEffort;
    enabledRoles: readonly string[];
    roleEfforts?: Partial<Record<string, OrchestratorEffort>>;
    approvePlanBeforeExecute: boolean;
    maxReviewCycles: OrchestratorReviewCycles;
  },
): OrchestratorConfig {
  const enabledSet = new Set(overrides.enabledRoles);
  const roles: Record<string, OrchestratorRoleConfig> = {};
  for (const [roleId, prev] of Object.entries(base.roles)) {
    roles[roleId] = {
      ...prev,
      enabled: enabledSet.has(roleId),
      effort: overrides.roleEfforts?.[roleId] ?? prev.effort,
    };
  }
  return {
    coordinator: {
      ...base.coordinator,
      effort: overrides.coordinatorEffort ?? base.coordinator.effort,
    },
    roles,
    approvePlanBeforeExecute: overrides.approvePlanBeforeExecute,
    maxReviewCycles: overrides.maxReviewCycles,
  };
}

export function buildBuiltInOrchestratorPresets(
  entries: readonly ProviderSnapshotEntry[] | undefined,
  customRoles: readonly OrchestratorRoleMeta[] = [],
): OrchestratorPreset[] {
  const base = buildDefaultOrchestratorConfig(entries, customRoles);
  return [
    {
      id: "builtin:padrao",
      name: "Padrão Luna (Equilibrado)",
      description: "Planejador + Executor + Revisor + Testador · aprovação ligada",
      builtIn: true,
      config: base,
    },
    {
      id: "builtin:rapido",
      name: "Rápido & Econômico",
      description: "Executor + Testador sem planejador separado · execução direta",
      builtIn: true,
      config: withRoleOverrides(base, {
        coordinatorEffort: "low",
        enabledRoles: ["executor", "qa"],
        roleEfforts: { executor: "medium", qa: "low" },
        approvePlanBeforeExecute: false,
        maxReviewCycles: 1,
      }),
    },
    {
      id: "builtin:feature",
      name: "Feature Completa",
      description:
        "Pesquisador + Arquiteto + Planejador + Executor + Interface + Revisor + Testador",
      builtIn: true,
      config: withRoleOverrides(base, {
        coordinatorEffort: "medium",
        enabledRoles: [
          "researcher",
          "architect",
          "planner",
          "executor",
          "ui_designer",
          "reviewer",
          "qa",
        ],
        roleEfforts: { researcher: "low", architect: "high", planner: "high" },
        approvePlanBeforeExecute: true,
        maxReviewCycles: 2,
      }),
    },
    {
      id: "builtin:refactor",
      name: "Refatoração Segura",
      description: "Pesquisador + Arquiteto + Executor + Revisor + Testador",
      builtIn: true,
      config: withRoleOverrides(base, {
        coordinatorEffort: "medium",
        enabledRoles: ["researcher", "architect", "executor", "reviewer", "qa"],
        roleEfforts: { architect: "high", reviewer: "high" },
        approvePlanBeforeExecute: true,
        maxReviewCycles: 2,
      }),
    },
    {
      id: "builtin:debug",
      name: "Caça a Bugs (Debug)",
      description: "Pesquisador + Depurador + Executor + Testador · foco em causa raiz",
      builtIn: true,
      config: withRoleOverrides(base, {
        coordinatorEffort: "medium",
        enabledRoles: ["researcher", "debugger", "executor", "qa"],
        roleEfforts: { researcher: "low", debugger: "high", executor: "medium", qa: "medium" },
        approvePlanBeforeExecute: false,
        maxReviewCycles: 2,
      }),
    },
    {
      id: "builtin:critico",
      name: "Auditoria Crítica / Produção",
      description: "Arquitetura, Segurança, Dados e Testes em alto rigor",
      builtIn: true,
      config: withRoleOverrides(base, {
        coordinatorEffort: "high",
        enabledRoles: [
          "researcher",
          "architect",
          "planner",
          "executor",
          "reviewer",
          "qa",
          "security",
          "database",
        ],
        roleEfforts: { executor: "high", reviewer: "high", security: "high", qa: "medium" },
        approvePlanBeforeExecute: true,
        maxReviewCycles: 3,
      }),
    },
  ];
}

export function getActiveOrchestratorRoles(
  config: OrchestratorConfig,
  customRoles: readonly OrchestratorRoleMeta[] = [],
): OrchestratorRoleConfig[] {
  const orderedIds = getAllRoleMetas(customRoles).map((m) => m.id);
  const active: OrchestratorRoleConfig[] = [];
  for (const id of orderedIds) {
    const role = config.roles[id];
    if (role?.enabled) {
      active.push(role);
    }
  }
  return active;
}

/**
 * Generates a token-efficient coordinator system prompt using isolated subagent contexts
 * and compact structured handoffs (<= 1.5k tokens per stage, no raw history forwarding).
 */
export function buildOrchestratorSystemPrompt(
  config: OrchestratorConfig,
  customRoles: readonly OrchestratorRoleMeta[] = [],
): string {
  const activeRoles = getActiveOrchestratorRoles(config, customRoles);
  const plannerEnabled = config.roles.planner?.enabled === true;

  const roleLines = activeRoles.map((role) => {
    const meta = getRoleMetaById(role.id, customRoles);
    const name = meta?.name ?? role.id;
    const responsibility = meta?.responsibility ?? meta?.description ?? "Executar etapa designada.";
    const modelSpec = role.modelId ? `${role.provider}/${role.modelId}` : role.provider;
    const customNote = role.customPrompt?.trim()
      ? ` | Instrução extra do usuário: ${role.customPrompt.trim()}`
      : "";
    return `- **${name}** (\`${role.id}\`) -> modelo: \`${modelSpec}\`, effort/thinking: \`${role.effort}\` | ${responsibility}${customNote}`;
  });

  const planningInstruction = plannerEnabled
    ? "1. **Planejamento delegado:** O papel **Planejador** está ATIVO. Acione-o com o objetivo (e o resumo do Pesquisador/Arquiteto, se ativos) para gerar o DAG de tarefas com arquivos-alvo e critérios de aceite."
    : "1. **Planejamento direto:** O papel Planejador está DESATIVADO. Crie você mesmo um plano enxuto (DAG de tarefas independentes, arquivos-alvo e critérios de aceite) sem spawnar um planejador separado.";

  const approvalInstruction = config.approvePlanBeforeExecute
    ? "2. **Portão de aprovação:** Apresente o plano estruturado ao usuário e aguarde confirmação antes de disparar os Executores."
    : "2. **Execução direta:** Após definir o plano, dispare imediatamente as tarefas independentes sem aguardar aprovação manual.";

  const coordCustom = config.coordinator.customPrompt?.trim()
    ? [
        "",
        "## Instruções extras do usuário para o Coordenador",
        config.coordinator.customPrompt.trim(),
      ]
    : [];

  return [
    "Você é o **Orquestrador** desta sessão no Luna.",
    "",
    "## Regras de economia de tokens e preservação de contexto",
    "- **Contexto isolado obrigatório:** Nunca repasse histórico bruto de conversa para subagentes. Cada subagente nasce limpo e recebe APENAS: (a) objetivo da fatia, (b) handoff estruturado da etapa anterior (máx. ~1.500 tokens) e (c) caminhos exatos de arquivos ou `git diff` relevante.",
    "- **Paralelismo seguro:** Tarefas independentes do DAG devem ser executadas em paralelo via subagentes/workers separados; tarefas que editam os mesmos arquivos devem ser sequenciadas.",
    `- **Limite anti-loop:** Execute no máximo **${config.maxReviewCycles}** ciclo(s) de correção entre Executor ↔ Revisor/QA. Se não convergir, pause e reporte o bloqueio objetivo ao usuário.`,
    ...coordCustom,
    "",
    "## Papéis ativos configurados",
    roleLines.length > 0
      ? roleLines.join("\n")
      : "- Nenhum papel auxiliar ativo: execute você mesmo as etapas com entregas enxutas.",
    "",
    "## Fluxo de execução",
    planningInstruction,
    approvalInstruction,
    "3. **Título dos workers:** Ao criar cada worker, use exatamente o título `<Nome do papel>: <etapa>` (por exemplo `Executor: trocar a lista de provedores`), com o nome do papel como listado acima. O painel liga cada worker ao seu papel por esse título.",
    "4. **Handoff entre etapas:** Ao concluir uma etapa, extraia apenas decisões, arquivos alterados e pendências objetivas para alimentar a próxima etapa.",
    "5. **Consolidação final:** Apresente apenas o resumo técnico verificado (arquivos modificados, validações executadas e eventuais pendências).",
  ].join("\n");
}

export function resolveModelOptionOrFallback(
  options: readonly CliModelOption[],
  provider: string,
  modelId: string | null,
): CliModelOption | null {
  if (options.length === 0) return null;
  const exact = options.find(
    (opt) => opt.provider === provider && (opt.modelId ?? null) === (modelId ?? null),
  );
  if (exact) return exact;
  const sameProvider = options.find((opt) => opt.provider === provider);
  return sameProvider ?? options[0];
}

export function resolveThinkingForProvider(
  _entry: ProviderSnapshotEntry | undefined,
  effort: OrchestratorEffort,
): string {
  return effort;
}

export function formatAgentModelRef(model: Pick<AgentModelDefinition, "provider" | "id">): string {
  return `${model.provider}/${model.id}`;
}
