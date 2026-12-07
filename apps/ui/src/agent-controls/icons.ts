import type { ComponentType } from "react";
import {
  AlertTriangle,
  Bot,
  CircleHelp,
  Compass,
  Gauge,
  KeyRound,
  Lock,
  LockOpen,
  Rocket,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react-native";
import { isLucideIconName, pluginIconComponent } from "@/plugins/icons";
import { getModeVisuals, type AgentProviderDefinition } from "@getluna/protocol/provider-manifest";

export interface AgentControlIconProps {
  size: number;
  color: string;
  strokeWidth?: number;
}

export type AgentControlIcon = ComponentType<AgentControlIconProps>;

export const ThinkingIcon = Gauge;
export const PlanModeIcon = Compass;

const MODE_ICONS: Record<string, AgentControlIcon> = {
  Bot,
  Shield: Lock,
  ShieldAlert: AlertTriangle,
  ShieldCheck,
  ShieldEllipsis: SlidersHorizontal,
  ShieldOff: LockOpen,
  ShieldPlus: KeyRound,
  ShieldQuestionMark: CircleHelp,
};

const FEATURE_ICONS: Record<string, AgentControlIcon> = {
  "list-todo": Compass,
  "shield-check": ShieldCheck,
  zap: Rocket,
};

export function getAgentModeIcon(
  provider: string,
  modeId: string,
  providerDefinitions: AgentProviderDefinition[],
): AgentControlIcon {
  const icon = getModeVisuals(provider, modeId, providerDefinitions)?.icon;
  return (icon ? MODE_ICONS[icon] : undefined) ?? Bot;
}

export function getAgentModeOptionIcon(
  provider: string,
  modeId: string,
  providerDefinitions: AgentProviderDefinition[],
): AgentControlIcon | undefined {
  const icon = getModeVisuals(provider, modeId, providerDefinitions)?.icon;
  return icon ? MODE_ICONS[icon] : undefined;
}

/** A built-in control names its icon in kebab case; a plugin provider names a Lucide icon. */
export function getAgentFeatureIcon(icon?: string): AgentControlIcon {
  if (!icon) return Settings2;
  if (FEATURE_ICONS[icon]) return FEATURE_ICONS[icon];
  return isLucideIconName(icon) ? pluginIconComponent(icon) : Settings2;
}
