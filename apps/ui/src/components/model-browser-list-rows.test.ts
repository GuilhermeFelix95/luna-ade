import { describe, expect, it } from "vitest";
import type { ProviderSelectionModelRow } from "@/provider-selection/provider-selection";
import type { ModelPickerListItem } from "./model-browser-panes-view";
import {
  computeListEntryLayout,
  groupModelCards,
  resolveRevealTarget,
  type ListEntry,
} from "./model-browser-list-rows";

function model(modelId: string): ModelPickerListItem {
  const row: ProviderSelectionModelRow = {
    favoriteKey: `pi:${modelId}`,
    provider: "pi",
    providerLabel: "Pi",
    modelId,
    modelLabel: modelId,
  };
  return { kind: "model", key: `model:pi:${modelId}`, row, tag: null };
}

function heading(key: string): ListEntry {
  return { kind: "heading", key, title: key };
}

function item(modelId: string): ListEntry {
  const entry = model(modelId);
  return { kind: "item", key: entry.key, item: entry };
}

function fold(): ListEntry {
  return {
    kind: "item",
    key: "fold:pi",
    item: {
      kind: "fold",
      key: "fold:pi",
      providerId: "pi",
      foldKind: "older",
      count: 2,
      expanded: false,
    },
  };
}

describe("groupModelCards", () => {
  it("pairs consecutive models into card rows", () => {
    const rows = groupModelCards([item("a"), item("b"), item("c"), item("d")]);
    expect(rows.map((entry) => entry.kind)).toEqual(["cards", "cards"]);
    expect(rows[0]).toMatchObject({ kind: "cards", key: "cards:model:pi:a" });
    expect(rows[1]).toMatchObject({ kind: "cards", key: "cards:model:pi:c" });
  });

  it("gives an odd model its own card row", () => {
    const rows = groupModelCards([item("a"), item("b"), item("c")]);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ kind: "cards", items: [{ key: "model:pi:c" }] });
  });

  it("breaks a pair at a heading or at a non-model row, so those stay full width", () => {
    const rows = groupModelCards([heading("h"), item("a"), fold(), item("b"), item("c")]);
    expect(rows.map((entry) => entry.kind)).toEqual(["heading", "cards", "item", "cards"]);
  });
});

describe("computeListEntryLayout", () => {
  it("accumulates each row's height by its kind", () => {
    const rows = groupModelCards([heading("h"), item("a"), item("b"), fold()]);
    const layout = computeListEntryLayout(rows, { heading: 32, row: 36, cards: 80 });
    expect(layout).toEqual({ lengths: [32, 80, 36], offsets: [0, 32, 112] });
  });
});

describe("resolveRevealTarget", () => {
  it("reveals the first row as the list top, so a heading above it stays in view", () => {
    const rows = groupModelCards([heading("h"), item("a"), item("b"), item("c")]);
    expect(resolveRevealTarget(rows, "model:pi:a")).toBe("top");
  });

  it("reveals a card row by the index of the row holding the active card", () => {
    const rows = groupModelCards([heading("h"), item("a"), item("b"), item("c")]);
    expect(resolveRevealTarget(rows, "model:pi:c")).toBe(2);
  });

  it("reveals nothing without an active key", () => {
    const rows = groupModelCards([item("a")]);
    expect(resolveRevealTarget(rows, null)).toBeNull();
  });
});
