import { JSDOM } from "jsdom";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { WelcomeScreen } from "./welcome-screen";

const effects = vi.hoisted(() => ({ complete: vi.fn(async () => {}), replace: vi.fn() }));
vi.mock("expo-router", () => ({ useRouter: () => ({ replace: effects.replace }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("react-native", () => ({ ScrollView: "div", View: "div", Text: "span" }));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("@/components/icons/luna-logo", () => ({ LunaLogo: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/hooks/use-open-add-project", () => ({ useOpenAddProject: () => vi.fn() }));
vi.mock("@/onboarding/chat-bubble", () => ({ AgentRows: () => null }));
vi.mock("@/onboarding/use-onboarding-scan", () => ({
  useOnboardingProjects: () => [],
  useOnboardingScan: () => null,
}));
vi.mock("@/onboarding/use-first-use-status", () => ({
  markFirstUseOnboardingCompleted: effects.complete,
}));
vi.mock("@/onboarding/chips", () => ({
  ChatChips: ({ chips }: { chips: import("@/onboarding/chips").ChatChip[] }) => (
    <>
      {chips.map((chip) => (
        <button type="button" key={chip.key} disabled={chip.disabled} onClick={chip.onPress}>
          {chip.label}
        </button>
      ))}
    </>
  ),
}));

it("defers completion through a daemon failure and enters once after recovery", async () => {
  const dom = new JSDOM();
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const client = new QueryClient();
  const retry = vi.fn();
  const screen = (connection: "waiting" | "failed" | "ready") => (
    <QueryClientProvider client={client}>
      <WelcomeScreen connection={connection} retryConnection={retry} />
    </QueryClientProvider>
  );

  try {
    const view = render(screen("waiting"));
    fireEvent.click(view.getByText("onboarding.chat.chips.skip"));
    fireEvent.click(view.getByText("onboarding.chat.chips.start"));
    expect(view.getByText("onboarding.direct.waiting")).toHaveProperty("disabled", true);
    expect(effects.complete).not.toHaveBeenCalled();

    view.rerender(screen("failed"));
    expect(view.getByText("startup.errorDescription")).toBeTruthy();
    expect(effects.replace).not.toHaveBeenCalled();

    view.rerender(screen("ready"));
    await waitFor(() => expect(effects.replace).toHaveBeenCalledTimes(1));
    expect(effects.complete).toHaveBeenCalledTimes(1);
  } finally {
    cleanup();
    client.clear();
    dom.window.close();
    vi.unstubAllGlobals();
  }
});
