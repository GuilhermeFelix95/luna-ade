import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { OnboardingAgent, OnboardingAgentInstallation } from "./script";

const styles = StyleSheet.create((theme) => ({
  lunaRow: {
    alignItems: "flex-start",
  },
  luna: {
    maxWidth: "80%",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    borderRadius: theme.borderRadius["2xl"],
    borderBottomLeftRadius: theme.borderRadius.base,
    backgroundColor: theme.colors.brandRoseTint,
  },
  lunaText: {
    color: theme.colors.brandInk,
    fontSize: theme.fontSize.content,
  },
  userRow: {
    alignItems: "flex-end",
  },
  user: {
    maxWidth: "80%",
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    borderRadius: theme.borderRadius["2xl"],
    borderBottomRightRadius: theme.borderRadius.base,
    backgroundColor: theme.colors.brandRose,
  },
  userText: {
    color: theme.colors.brandRoseForeground,
    fontSize: theme.fontSize.content,
  },
  agentRows: {
    gap: theme.spacing[1],
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  agentLabel: {
    color: theme.colors.brandInk,
    fontSize: theme.fontSize.base,
  },
  agentStatus: {
    color: theme.colors.brandMuted,
    fontSize: theme.fontSize.sm,
  },
  agentDotReady: {
    color: theme.colors.statusSuccess,
    fontSize: theme.fontSize.sm,
  },
  agentDotIdle: {
    color: theme.colors.brandMuted,
    fontSize: theme.fontSize.sm,
  },
}));

export function LunaBubble({ children }: { children: ReactNode }) {
  return (
    <View style={styles.lunaRow}>
      <View style={styles.luna}>{children}</View>
    </View>
  );
}

export function LunaText({ children }: { children: string }) {
  return <Text style={styles.lunaText}>{children}</Text>;
}

export function UserBubble({ text }: { text: string }) {
  return (
    <View style={styles.userRow}>
      <View style={styles.user}>
        <Text style={styles.userText}>{text}</Text>
      </View>
    </View>
  );
}

function InstallationStatus({ installation }: { installation: OnboardingAgentInstallation }) {
  const { t } = useTranslation();
  switch (installation.status) {
    case "installed":
      if (installation.version === null) {
        return <Text style={styles.agentStatus}>{t("onboarding.chat.agents.installed")}</Text>;
      }
      return (
        <Text style={styles.agentStatus}>
          {t("onboarding.chat.agents.installedVersion", { version: installation.version })}
        </Text>
      );
    case "not_installed":
      return <Text style={styles.agentStatus}>{t("onboarding.chat.agents.notInstalled")}</Text>;
    case "unknown":
      return <Text style={styles.agentStatus}>{t("onboarding.chat.agents.unknown")}</Text>;
  }
}

function AgentRow({ agent }: { agent: OnboardingAgent }) {
  const ready = agent.installation.status === "installed";
  return (
    <View style={styles.agentRow}>
      <Text style={ready ? styles.agentDotReady : styles.agentDotIdle}>{ready ? "●" : "○"}</Text>
      <Text style={styles.agentLabel}>{agent.label}</Text>
      <InstallationStatus installation={agent.installation} />
    </View>
  );
}

export function AgentRows({ agents }: { agents: readonly OnboardingAgent[] }) {
  return (
    <View style={styles.agentRows}>
      {agents.map((agent) => (
        <AgentRow key={agent.provider} agent={agent} />
      ))}
    </View>
  );
}
