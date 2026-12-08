import { useEffect, useReducer } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import { LunaLogo } from "@/components/icons/luna-logo";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import { buildNewWorkspaceRoute, buildOpenProjectRoute } from "@/utils/host-routes";
import { AgentRows, LunaBubble, LunaText, UserBubble } from "@/onboarding/chat-bubble";
import { ChatChips, type ChatChip } from "@/onboarding/chips";
import {
  CHAT_INITIAL,
  chipIntentsFor,
  reduceChat,
  type ChipIntent,
  type ChatTurn,
} from "@/onboarding/chat-transcript";
import type { OnboardingProject, OnboardingState, OnboardingTarget } from "@/onboarding/script";
import { markFirstUseOnboardingCompleted } from "@/onboarding/use-first-use-status";
import { useOnboardingProjects, useOnboardingScan } from "@/onboarding/use-onboarding-scan";

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  scroll: {
    flex: 1,
  },
  content: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[4],
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  headerText: {
    color: theme.colors.brandMuted,
    fontSize: theme.fontSize.sm,
  },
  turns: {
    gap: theme.spacing[3],
  },
  saveError: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
}));

function chipKey(intent: ChipIntent): string {
  if (intent.kind === "pickProject") return `project-${intent.project.key}`;
  return intent.kind;
}

function StepMessage({
  state,
  projects,
}: {
  state: OnboardingState;
  projects: readonly OnboardingProject[];
}) {
  const { t } = useTranslation();
  switch (state.step) {
    case "asking":
      return <LunaText>{t("onboarding.chat.greeting")}</LunaText>;
    case "scanning":
      return <LunaText>{t("onboarding.chat.typing")}</LunaText>;
    case "error":
      if (state.reason === "no_host") {
        return <LunaText>{t("onboarding.chat.errors.noHost")}</LunaText>;
      }
      return <LunaText>{t("onboarding.chat.errors.failed")}</LunaText>;
    case "noAgents":
      return <LunaText>{t("onboarding.chat.noAgents")}</LunaText>;
    case "agents":
      return (
        <>
          <LunaText>{t("onboarding.chat.agents.found")}</LunaText>
          <AgentRows agents={state.agents} />
          <LunaText>
            {projects.length > 0
              ? t("onboarding.chat.projects.offer")
              : t("onboarding.chat.projects.none")}
          </LunaText>
        </>
      );
    case "manual":
      return <LunaText>{t("onboarding.chat.manual")}</LunaText>;
    case "done":
      return <DoneMessage target={state.target} />;
  }
}

function DoneMessage({ target }: { target: OnboardingTarget }) {
  const { t } = useTranslation();
  if (target.kind === "project") {
    return (
      <LunaText>{t("onboarding.chat.done.project", { project: target.project.label })}</LunaText>
    );
  }
  if (target.kind === "folder") {
    return <LunaText>{t("onboarding.chat.done.folder")}</LunaText>;
  }
  return <LunaText>{t("onboarding.chat.done.skip")}</LunaText>;
}

/** Only the newest scan turn is a typing indicator; older ones are dropped from the transcript. */
function isHiddenTurn(turn: ChatTurn, isLast: boolean): boolean {
  return turn.kind === "luna" && turn.state.step === "scanning" && !isLast;
}

export function WelcomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const scan = useOnboardingScan();
  const projects = useOnboardingProjects();
  const openAddProject = useOpenAddProject();
  const [chat, dispatchChat] = useReducer(reduceChat, CHAT_INITIAL);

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
          }),
        );
        return;
      }
      router.replace(buildOpenProjectRoute());
      if (target.kind === "folder") openAddProject();
    },
  });

  // The scan is read while the chat waits on it; its result is one event, not a state to mirror.
  useEffect(() => {
    if (chat.state.step !== "scanning" || scan === null) return;
    dispatchChat({ event: { type: "scanned", scan } });
  }, [chat.state.step, scan]);

  const chipLabel = (intent: ChipIntent): string => {
    switch (intent.kind) {
      case "look":
        return t("onboarding.chat.chips.look");
      case "choose":
        return t("onboarding.chat.chips.choose");
      case "skip":
        return t("onboarding.chat.chips.skip");
      case "pickProject":
        return intent.project.label;
      case "pickFolder":
        return t("onboarding.chat.chips.otherFolder");
      case "start":
        return finish.isPending ? t("onboarding.chat.saving") : t("onboarding.chat.chips.start");
    }
  };

  const runIntent = (intent: ChipIntent) => {
    switch (intent.kind) {
      case "look":
        dispatchChat({ event: { type: "look" }, userText: chipLabel(intent) });
        return;
      case "choose":
        dispatchChat({ event: { type: "choose" }, userText: chipLabel(intent) });
        return;
      case "skip":
        dispatchChat({ event: { type: "skip" }, userText: chipLabel(intent) });
        return;
      case "pickProject":
        dispatchChat({
          event: { type: "pickProject", project: intent.project },
          userText: intent.project.label,
        });
        return;
      case "pickFolder":
        dispatchChat({ event: { type: "pickFolder" }, userText: chipLabel(intent) });
        return;
      case "start":
        if (chat.state.step === "done") finish.mutate(chat.state.target);
        return;
    }
  };

  const chips: ChatChip[] = chipIntentsFor(chat.state, projects).map(({ intent, tone }) => ({
    key: chipKey(intent),
    testID: `welcome-chip-${chipKey(intent)}`,
    label: chipLabel(intent),
    tone,
    disabled: finish.isPending,
    loading: intent.kind === "start" && finish.isPending,
    onPress: () => runIntent(intent),
  }));

  const lastIndex = chat.turns.length - 1;
  return (
    <View style={styles.root}>
      <ScrollView style={styles.scroll} testID="welcome-screen">
        <View style={styles.content}>
          <View style={styles.header}>
            <LunaLogo size={28} />
            <Text style={styles.headerText}>{t("onboarding.chat.header")}</Text>
          </View>

          <View style={styles.turns}>
            {chat.turns.map((turn, index) => {
              if (isHiddenTurn(turn, index === lastIndex)) return null;
              if (turn.kind === "user") {
                return <UserBubble key={turn.id} text={turn.text} />;
              }
              return (
                <LunaBubble key={turn.id}>
                  <StepMessage state={turn.state} projects={projects} />
                </LunaBubble>
              );
            })}
          </View>

          <ChatChips chips={chips} />
          {finish.isError ? (
            <Text style={styles.saveError}>{t("onboarding.chat.saveFailed")}</Text>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
