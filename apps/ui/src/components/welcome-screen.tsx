import { useEffect, useReducer, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import { LunaLogo } from "@/components/icons/luna-logo";
import { Button } from "@/components/ui/button";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import {
  buildNewWorkspaceRoute,
  buildOpenProjectRoute,
} from "@/utils/host-routes";
import { AgentRows } from "@/onboarding/chat-bubble";
import { ChatChips } from "@/onboarding/chips";
import { chipIntentsFor, type ChipIntent } from "@/onboarding/chat-transcript";
import {
  ONBOARDING_INITIAL_STATE,
  reduceOnboarding,
  type OnboardingTarget,
} from "@/onboarding/script";
import { markFirstUseOnboardingCompleted } from "@/onboarding/use-first-use-status";
import {
  useOnboardingProjects,
  useOnboardingScan,
} from "@/onboarding/use-onboarding-scan";

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface0 },
  frame: { flexGrow: 1 },
  header: {
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  body: {
    flexGrow: 1,
    justifyContent: "center",
    width: "100%",
    maxWidth: 478,
    alignSelf: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[4],
  },
  title: {
    color: theme.colors.brandInk,
    fontSize: theme.fontSize.xl,
    fontWeight: "600",
  },
  copy: { color: theme.colors.brandMuted, fontSize: theme.fontSize.base },
  footer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    padding: theme.spacing[4],
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));

export function WelcomeScreen({
  connection,
  retryConnection,
}: {
  connection: "waiting" | "failed" | "ready";
  retryConnection: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [state, dispatch] = useReducer(
    reduceOnboarding,
    ONBOARDING_INITIAL_STATE
  );
  const [queuedTarget, setQueuedTarget] = useState<OnboardingTarget | null>(
    null
  );
  const scan = useOnboardingScan(
    state.step === "scanning" && connection === "ready"
  );
  const projects = useOnboardingProjects();
  const openAddProject = useOpenAddProject();

  const finish = useMutation({
    mutationFn: async (target: OnboardingTarget) => {
      await markFirstUseOnboardingCompleted();
      return target;
    },
    onSuccess: (target) => {
      if (target.kind === "project") {
        router.replace(
          buildNewWorkspaceRoute({
            serverId: target.project.serverId,
            sourceDirectory: target.project.repoRoot,
            displayName: target.project.label,
            projectId: target.project.projectId,
          })
        );
        return;
      }
      router.replace(buildOpenProjectRoute());
      if (target.kind === "folder") openAddProject();
    },
  });
  const { mutate } = finish;

  useEffect(() => {
    if (state.step !== "scanning") return;
    if (connection === "failed") {
      dispatch({ type: "scanned", scan: { status: "no_host" } });
    } else if (scan !== null) {
      dispatch({ type: "scanned", scan });
    }
  }, [state.step, connection, scan]);

  useEffect(() => {
    if (connection !== "ready" || queuedTarget === null) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setQueuedTarget(null);
      mutate(queuedTarget);
    });
    return () => {
      active = false;
    };
  }, [connection, mutate, queuedTarget]);

  const title = t(`onboarding.direct.titles.${state.step}`);
  const projectCopy = projects.length
    ? t("onboarding.direct.chooseProject")
    : t("onboarding.chat.projects.none");
  let description: string;
  switch (state.step) {
    case "asking":
      description = t("onboarding.direct.intro");
      break;
    case "scanning":
      description = t("onboarding.direct.scan");
      break;
    case "agents":
    case "manual":
      description = projectCopy;
      break;
    case "error":
      description = t(
        state.reason === "no_host"
          ? "onboarding.chat.errors.noHost"
          : "onboarding.chat.errors.failed"
      );
      break;
    case "noAgents":
      description = t("onboarding.chat.noAgents");
      break;
    case "done":
      description =
        state.target.kind === "project"
          ? state.target.project.label
          : t(
              state.target.kind === "folder"
                ? "onboarding.chat.done.folder"
                : "onboarding.chat.done.skip"
            );
      break;
  }

  const waitingToFinish = queuedTarget !== null && connection === "waiting";

  const chipLabel = (intent: ChipIntent): string => {
    switch (intent.kind) {
      case "look":
        return t("onboarding.direct.detect");
      case "choose":
        return t("onboarding.direct.manual");
      case "skip":
        return t("onboarding.chat.chips.skip");
      case "pickProject":
        return intent.project.label;
      case "pickFolder":
        return t("onboarding.chat.chips.otherFolder");
      case "start":
        if (waitingToFinish) return t("onboarding.direct.waiting");
        return finish.isPending
          ? t("onboarding.chat.saving")
          : t("onboarding.chat.chips.start");
    }
  };

  const runIntent = (intent: ChipIntent) => {
    if (intent.kind === "start") {
      if (state.step !== "done") return;
      if (connection === "ready") mutate(state.target);
      else setQueuedTarget(state.target);
      return;
    }
    if (intent.kind === "pickProject") {
      dispatch({ type: "pickProject", project: intent.project });
    } else {
      dispatch({ type: intent.kind });
    }
  };

  const chips = chipIntentsFor(state, projects).map(({ intent, tone }) => {
    const key =
      intent.kind === "pickProject"
        ? `project-${intent.project.key}`
        : intent.kind;
    return {
      key,
      testID: `welcome-chip-${key}`,
      label: chipLabel(intent),
      tone,
      disabled:
        finish.isPending ||
        queuedTarget !== null ||
        (intent.kind === "start" && connection === "failed"),
      loading: intent.kind === "start" && (finish.isPending || waitingToFinish),
      onPress: () => runIntent(intent),
    };
  });

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.frame}
      testID="welcome-screen"
    >
      <View style={styles.header}>
        <Text style={styles.copy}>Luna</Text>
      </View>
      <View style={styles.body}>
        <LunaLogo size={32} />
        <View>
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={styles.title}
          >
            {title}
          </Text>
          <Text style={styles.copy}>{description}</Text>
        </View>
        {state.step === "agents" ? <AgentRows agents={state.agents} /> : null}
        <ChatChips chips={chips} />
        {connection === "waiting" ? (
          <Text accessibilityLiveRegion="polite" style={styles.copy}>
            {t("onboarding.direct.starting")}
          </Text>
        ) : null}
        {connection === "failed" ? (
          <View>
            <Text accessibilityRole="alert" style={styles.error}>
              {t("startup.errorDescription")}
            </Text>
            <Button variant="outline" onPress={retryConnection}>
              {t("common.actions.retry")}
            </Button>
          </View>
        ) : null}
        {finish.isError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t("onboarding.chat.saveFailed")}
          </Text>
        ) : null}
      </View>
      {state.step === "asking" ? (
        <View style={styles.footer}>
          <Text style={styles.copy}>{t("onboarding.direct.local")}</Text>
          <Text style={styles.copy}>{t("onboarding.chat.header")}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}
