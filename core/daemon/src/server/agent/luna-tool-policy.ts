import type { ProviderLunaToolsPolicy } from "@getluna/protocol/provider-config";

interface ProviderLunaToolSettings {
  lunaTools?: ProviderLunaToolsPolicy;
}

export function resolveLunaToolPolicy(
  providerId: string,
  providerSettings: Readonly<Record<string, ProviderLunaToolSettings>> | undefined,
): ProviderLunaToolsPolicy | undefined {
  return providerSettings?.[providerId]?.lunaTools;
}

export function isLunaToolEnabled(
  policy: ProviderLunaToolsPolicy | undefined,
  toolName: string,
): boolean {
  if (toolName === "speak") {
    return true;
  }
  if (!isLunaToolPolicyEnabled(policy)) {
    return false;
  }
  return !policy?.disabledTools?.includes(toolName);
}

export function isLunaToolPolicyEnabled(policy: ProviderLunaToolsPolicy | undefined): boolean {
  return policy?.enabled !== false;
}
