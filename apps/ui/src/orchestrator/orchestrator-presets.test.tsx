import React from "react";
import { JSDOM } from "jsdom";
import { act, fireEvent, render, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  values: new Map<string, string>(),
  onPresetName: undefined as undefined | ((value: string) => void),
  rolesRead: undefined as Promise<string | null> | undefined,
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) =>
      key.includes("customRoles") && state.rolesRead
        ? state.rolesRead
        : (state.values.get(key) ?? null),
    setItem: async (key: string, value: string) => {
      state.values.set(key, value);
    },
    removeItem: async (key: string) => {
      state.values.delete(key);
    },
  },
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("react-native", async () => {
  const R = await import("react");
  return {
    View: ({ children }: { children?: React.ReactNode }) => R.createElement("div", null, children),
    Text: ({ children }: { children?: React.ReactNode }) => R.createElement("span", null, children),
  };
});
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: undefined, isLoading: false }),
}));
vi.mock("@/components/adaptive-modal-sheet", async () => {
  const R = await import("react");
  return {
    AdaptiveModalSheet: ({ visible, children }: { visible: boolean; children?: React.ReactNode }) =>
      visible ? R.createElement("div", null, children) : null,
    AdaptiveTextInput: ({
      initialValue,
      onChangeText,
      placeholder,
    }: {
      initialValue?: string;
      onChangeText?: (value: string) => void;
      placeholder?: string;
    }) => {
      if (placeholder === "Nome do preset...") state.onPresetName = onChangeText;
      return R.createElement("input", { defaultValue: initialValue, placeholder });
    },
  };
});
vi.mock("@/components/ui/button", async () => {
  const R = await import("react");
  return {
    Button: ({
      children,
      onPress,
      disabled,
    }: {
      children?: React.ReactNode;
      onPress?: () => void;
      disabled?: boolean;
    }) => R.createElement("button", { type: "button", onClick: onPress, disabled }, children),
  };
});
vi.mock("@/components/ui/select-field", async () => {
  const R = await import("react");
  return {
    SelectField: ({
      label,
      selectedDisplay,
    }: {
      label: string;
      selectedDisplay?: { label: string };
    }) => R.createElement("div", { "data-testid": label }, selectedDisplay?.label),
  };
});
vi.mock("@/components/ui/checkbox", () => ({ CheckboxRow: () => null }));
vi.mock("@/components/ui/segmented-control", () => ({ SegmentedControl: () => null }));
vi.mock("@/components/ui/switch", () => ({ Switch: () => null }));
vi.mock("./role-skills-editor", () => ({ RoleSkillsEditor: () => null }));
import { OrchestratorModal } from "./orchestrator-modal";
const noop = () => {};

beforeEach(() => {
  state.values.clear();
  state.rolesRead = undefined;
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("navigator", dom.window.navigator);
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

it("waits for saved presets before allowing a new preset to be created", async () => {
  let finish: (value: string | null) => void = () => {};
  state.rolesRead = new Promise((resolve) => {
    finish = resolve;
  });
  const view = render(
    <OrchestratorModal visible serverId="host" cwd={null} onClose={noop} onStart={noop} />,
  );
  expect((view.getByText("Salvar preset") as HTMLButtonElement).disabled).toBe(true);
  await act(async () => {
    finish(null);
  });
  await waitFor(() =>
    expect((view.getByText("Salvar preset") as HTMLButtonElement).disabled).toBe(false),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows and restores a newly saved preset", async () => {
  const props = {
    visible: true,
    serverId: "host",
    cwd: null,
    onClose: () => {},
    onStart: () => {},
  };
  const view = render(<OrchestratorModal {...props} />);
  await act(async () => {});
  fireEvent.click(view.getByText("Salvar preset"));
  act(() => state.onPresetName?.("Minha equipe"));
  fireEvent.click(view.getByText("Salvar"));
  await waitFor(() =>
    expect(view.getByTestId("Preset de equipe").textContent).toBe("Minha equipe"),
  );
  view.unmount();
  const reopened = render(<OrchestratorModal {...props} />);
  await waitFor(() =>
    expect(reopened.getByTestId("Preset de equipe").textContent).toBe("Minha equipe"),
  );
});
