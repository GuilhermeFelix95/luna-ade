import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => {
  const values = new Map<string, string>();
  return {
    default: {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: async (key: string) => {
        values.delete(key);
      },
      clear: async () => {
        values.clear();
      },
    },
  };
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import { loadSelectedOrchestratorPreset, saveSelectedOrchestratorPreset } from "./storage";

describe("orchestrator preset selection", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("restores the selected preset after reloading", async () => {
    await saveSelectedOrchestratorPreset("custom:123");
    expect(await loadSelectedOrchestratorPreset()).toBe("custom:123");
  });
});
