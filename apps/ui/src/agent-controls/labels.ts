import { i18n } from "@/i18n/i18next";

interface ControlLabelInput {
  id: string;
  label?: string | null;
}

function sentenceCase(value: string): string {
  if (!value) {
    return value;
  }
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function splitCompactLabel(value: string, splitHyphen: boolean): string {
  const separatorPattern = splitHyphen ? /[_-]+/g : /_+/g;

  return value
    .replace(separatorPattern, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function formatControlLabel(option: ControlLabelInput, splitHyphen: boolean): string {
  const rawLabel = (option.label ?? option.id).trim();
  return sentenceCase(splitCompactLabel(rawLabel, splitHyphen));
}

const PT_THINKING_LABELS: Record<string, string> = {
  off: "Desligado",
  none: "Nenhum",
  minimal: "Mínimo",
  low: "Baixo",
  medium: "Médio",
  high: "Alto",
  max: "Máximo",
  auto: "Automático",
};

const PT_MODE_LABELS: Record<string, string> = {
  default: "Padrão",
  ask: "Perguntar",
  auto: "Automático",
  autoedit: "Edição automática",
  acceptedits: "Aceitar edições",
  plan: "Plano",
  readonly: "Somente leitura",
  fullaccess: "Acesso total",
  bypasspermissions: "Ignorar permissões",
  dontask: "Não perguntar",
  yolo: "Acesso total",
};

function isPortugueseLocale(): boolean {
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? "").toLowerCase();
  return lang.startsWith("pt");
}

function compactKey(value: string): string {
  return value.replace(/[\s_-]+/g, "").toLowerCase();
}

export function formatAgentModeLabel(mode: ControlLabelInput): string {
  const rawLabel = (mode.label ?? mode.id).trim();
  if (isPortugueseLocale()) {
    const pt = PT_MODE_LABELS[compactKey(rawLabel)] ?? PT_MODE_LABELS[compactKey(mode.id)];
    if (pt) return pt;
  }
  return formatControlLabel(mode, mode.label == null);
}

export function formatThinkingOptionLabel(option: ControlLabelInput): string {
  const rawLabel = (option.label ?? option.id).trim();
  const compactLabel = compactKey(rawLabel);

  if (compactLabel === "xhigh" || compactLabel === "extrahigh") {
    return i18n.t("agentControls.thinking.extraHigh");
  }

  if (isPortugueseLocale()) {
    const pt = PT_THINKING_LABELS[compactLabel] ?? PT_THINKING_LABELS[compactKey(option.id)];
    if (pt) return pt;
  }

  return formatControlLabel(option, true);
}
