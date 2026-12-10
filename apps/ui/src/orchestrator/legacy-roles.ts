import type { OrchestratorRoleConfig, OrchestratorRoleMeta } from "./model";

/**
 * Built-in roles that left the fixed list. Sessions and presets saved with one of them enabled keep
 * it, as a custom role with the text it always had.
 */
export const LEGACY_ROLE_METAS: Record<string, OrchestratorRoleMeta> = {
  refactorer: {
    id: "refactorer",
    name: "Refatorador",
    tag: "limpeza",
    description: "Elimina duplicação, extrai helpers e reduz complexidade",
    defaultEnabled: false,
    defaultEffort: "medium",
    preferredTier: "balanced",
    isCustom: true,
    responsibility:
      "Simplificar código recém-alterado mantendo comportamento idêntico e assinaturas limpas.",
  },
  performance: {
    id: "performance",
    name: "Performance",
    tag: "latência",
    description: "Analisa gargalos de CPU/memória, re-renders e I/O bloqueante",
    defaultEnabled: false,
    defaultEffort: "medium",
    preferredTier: "balanced",
    isCustom: true,
    responsibility:
      "Identificar loops caros, memoização ausente, I/O síncrono e alocação excessiva no diff.",
  },
  docs: {
    id: "docs",
    name: "Documentador",
    tag: "docs",
    description: "Atualiza README, JSDoc/docstrings e guias afetados pelo diff",
    defaultEnabled: false,
    defaultEffort: "low",
    preferredTier: "fast",
    isCustom: true,
    responsibility:
      "Atualizar somente a documentação impactada pelas mudanças sem inventar comportamentos.",
  },
  devops: {
    id: "devops",
    name: "DevOps / CI",
    tag: "infra",
    description: "Ajusta scripts de build, workflows de CI, Docker e variáveis",
    defaultEnabled: false,
    defaultEffort: "medium",
    preferredTier: "balanced",
    isCustom: true,
    responsibility:
      "Garantir que pipelines, builds, paths de workspace e scripts de ambiente permaneçam íntegros.",
  },
  migration: {
    id: "migration",
    name: "Migração & Compat",
    tag: "compat",
    description: "Verifica retrocompatibilidade de payloads, schemas e dados antigos",
    defaultEnabled: false,
    defaultEffort: "medium",
    preferredTier: "balanced",
    isCustom: true,
    responsibility:
      "Assegurar que dados persistidos ou clientes antigos não quebrem após a alteração.",
  },
  accessibility: {
    id: "accessibility",
    name: "Acessibilidade",
    tag: "a11y",
    description: "Confere navegação por teclado, foco, contraste e labels ARIA",
    defaultEnabled: false,
    defaultEffort: "low",
    preferredTier: "fast",
    isCustom: true,
    responsibility:
      "Validar `accessibilityLabel`, foco de teclado, Escape em modais e contraste mínimo.",
  },
  i18n: {
    id: "i18n",
    name: "Localização (i18n)",
    tag: "idiomas",
    description: "Garante chaves de tradução consistentes e sem texto solto",
    defaultEnabled: false,
    defaultEffort: "low",
    preferredTier: "fast",
    isCustom: true,
    responsibility:
      "Verificar consistência de chaves de i18n, placeholders e formatação de datas/números.",
  },
  api_contracts: {
    id: "api_contracts",
    name: "Contratos & Tipos",
    tag: "protocolo",
    description: "Valida schemas Zod, tipos compartilhados e bordas IPC/WS",
    defaultEnabled: false,
    defaultEffort: "medium",
    preferredTier: "balanced",
    isCustom: true,
    responsibility: "Garantir alinhamento estrito entre protocol, daemon e UI sem casts inseguros.",
  },
  e2e_tester: {
    id: "e2e_tester",
    name: "Testes E2E",
    tag: "e2e",
    description: "Cria ou atualiza testes de fluxo completo no navegador/app",
    defaultEnabled: false,
    defaultEffort: "medium",
    preferredTier: "balanced",
    isCustom: true,
    responsibility:
      "Cobrir fluxos críticos ponta a ponta com seletores estáveis (`testID`) e asserções reais.",
  },
  spec_triage: {
    id: "spec_triage",
    name: "Triagem & Spec",
    tag: "escopo",
    description: "Clarifica ambiguidades do pedido e fixa critérios antes de codar",
    defaultEnabled: false,
    defaultEffort: "low",
    preferredTier: "fast",
    isCustom: true,
    responsibility:
      "Transformar requisitos vagos em lista objetiva de critérios testáveis e fora de escopo.",
  },
};

/** The legacy roles a saved config still uses, as custom roles the user does not have yet. */
export function promoteLegacyRoles(
  savedRoles: readonly Record<string, OrchestratorRoleConfig>[],
  existing: readonly OrchestratorRoleMeta[],
): OrchestratorRoleMeta[] {
  const known = new Set(existing.map((role) => role.id));
  const promoted: OrchestratorRoleMeta[] = [];
  for (const roles of savedRoles) {
    for (const [id, role] of Object.entries(roles)) {
      const legacy = LEGACY_ROLE_METAS[id];
      if (!legacy || !role.enabled || known.has(id)) continue;
      known.add(id);
      promoted.push(legacy);
    }
  }
  return promoted;
}
