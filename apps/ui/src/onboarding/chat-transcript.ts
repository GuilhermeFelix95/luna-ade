import {
  ONBOARDING_INITIAL_STATE,
  reduceOnboarding,
  type OnboardingEvent,
  type OnboardingProject,
  type OnboardingState,
} from "./script";

/** A Luna message is the step it was written for; its copy and chips are derived from that step. */
export type ChatTurn =
  | { kind: "luna"; id: number; state: OnboardingState }
  | { kind: "user"; id: number; text: string };

export interface ChatModel {
  state: OnboardingState;
  turns: readonly ChatTurn[];
}

export interface ChatAction {
  event: OnboardingEvent;
  /** What the user tapped, shown as their message. Absent for events the app raises itself. */
  userText?: string;
}

export const CHAT_INITIAL: ChatModel = {
  state: ONBOARDING_INITIAL_STATE,
  turns: [{ kind: "luna", id: 0, state: ONBOARDING_INITIAL_STATE }],
};

/** Applies one event and appends its turns. An event that moves nothing appends nothing. */
export function reduceChat(model: ChatModel, action: ChatAction): ChatModel {
  const state = reduceOnboarding(model.state, action.event);
  if (state === model.state) return model;

  const userTurns: ChatTurn[] =
    action.userText === undefined
      ? []
      : [{ kind: "user", id: model.turns.length, text: action.userText }];
  const lunaId = model.turns.length + userTurns.length;
  return {
    state,
    turns: [...model.turns, ...userTurns, { kind: "luna", id: lunaId, state }],
  };
}

export type ChipIntent =
  | { kind: "look" }
  | { kind: "choose" }
  | { kind: "skip" }
  | { kind: "pickProject"; project: OnboardingProject }
  | { kind: "pickFolder" }
  | { kind: "start" };

export interface ChatChipIntent {
  intent: ChipIntent;
  tone: "primary" | "secondary" | "ghost";
}

/** The quick replies a step offers. Only the current step's chips are tappable. */
export function chipIntentsFor(
  state: OnboardingState,
  projects: readonly OnboardingProject[],
): ChatChipIntent[] {
  switch (state.step) {
    case "asking":
      return [
        { intent: { kind: "look" }, tone: "primary" },
        { intent: { kind: "choose" }, tone: "secondary" },
        { intent: { kind: "skip" }, tone: "ghost" },
      ];
    case "scanning":
      return [{ intent: { kind: "skip" }, tone: "ghost" }];
    case "error":
      return [
        { intent: { kind: "choose" }, tone: "primary" },
        { intent: { kind: "skip" }, tone: "ghost" },
      ];
    case "noAgents":
      return [{ intent: { kind: "skip" }, tone: "secondary" }];
    case "agents":
    case "manual":
      return projectAndFolderIntents(projects);
    case "done":
      return [{ intent: { kind: "start" }, tone: "primary" }];
  }
}

function projectAndFolderIntents(projects: readonly OnboardingProject[]): ChatChipIntent[] {
  const projectChips: ChatChipIntent[] = projects.map((project, index) => ({
    intent: { kind: "pickProject", project },
    tone: index === 0 ? "primary" : "secondary",
  }));
  const folderTone = projects.length === 0 ? "primary" : "secondary";
  return [
    ...projectChips,
    { intent: { kind: "pickFolder" }, tone: folderTone },
    { intent: { kind: "skip" }, tone: "ghost" },
  ];
}
