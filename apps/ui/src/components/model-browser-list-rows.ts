import type { NavigableProfileRow } from "./model-browser-view";
import type { ModelPickerListItem } from "./model-browser-panes-view";

/**
 * The rows of a picker list. Consecutive models pair into a card row, so the grid is two cards
 * wide; headings, folds and profiles keep the full width of the list.
 */

export type ListEntryAction =
  | { kind: "editProfiles" }
  | { kind: "customizeProvider"; providerId: string; providerLabel: string };

type ModelCardItem<TProfile extends NavigableProfileRow> = Extract<
  ModelPickerListItem<TProfile>,
  { kind: "model" }
>;

export type ListEntry<TProfile extends NavigableProfileRow = NavigableProfileRow> =
  | {
      kind: "heading";
      key: string;
      title: string;
      action?: ListEntryAction;
      /** A provider heading leads with that provider's glyph. */
      providerId?: string;
    }
  | { kind: "note"; key: string; text: string; tone: "muted" | "error" }
  | { kind: "item"; key: string; item: ModelPickerListItem<TProfile> }
  | { kind: "cards"; key: string; items: ModelCardItem<TProfile>[] };

export interface ListEntryHeights {
  heading: number;
  row: number;
  cards: number;
}

export interface ListEntryLayout {
  lengths: number[];
  offsets: number[];
}

export function groupModelCards<TProfile extends NavigableProfileRow>(
  entries: readonly ListEntry<TProfile>[],
): ListEntry<TProfile>[] {
  const rows: ListEntry<TProfile>[] = [];
  let pending: ModelCardItem<TProfile>[] = [];
  const flush = () => {
    if (pending.length === 0) return;
    rows.push({ kind: "cards", key: `cards:${pending[0]?.key ?? ""}`, items: pending });
    pending = [];
  };
  for (const entry of entries) {
    if (entry.kind === "item" && entry.item.kind === "model") {
      pending.push(entry.item);
      if (pending.length === 2) flush();
      continue;
    }
    flush();
    rows.push(entry);
  }
  flush();
  return rows;
}

export function computeListEntryLayout<TProfile extends NavigableProfileRow>(
  entries: readonly ListEntry<TProfile>[],
  heights: ListEntryHeights,
): ListEntryLayout {
  const lengths: number[] = [];
  const offsets: number[] = [];
  let offset = 0;
  for (const entry of entries) {
    const length = entryHeight(entry, heights);
    lengths.push(length);
    offsets.push(offset);
    offset += length;
  }
  return { lengths, offsets };
}

function entryHeight<TProfile extends NavigableProfileRow>(
  entry: ListEntry<TProfile>,
  heights: ListEntryHeights,
): number {
  if (entry.kind === "heading") return heights.heading;
  if (entry.kind === "cards") return heights.cards;
  return heights.row;
}

/** The first row reveals as the list top, so a section heading above it stays in view. */
export function resolveRevealTarget<TProfile extends NavigableProfileRow>(
  entries: readonly ListEntry<TProfile>[],
  activeKey: string | null,
): "top" | number | null {
  if (!activeKey) return null;
  const index = entries.findIndex((entry) => entryHoldsKey(entry, activeKey));
  const firstItem = entries.findIndex((entry) => entry.kind !== "heading" && entry.kind !== "note");
  return index === firstItem ? "top" : index;
}

function entryHoldsKey<TProfile extends NavigableProfileRow>(
  entry: ListEntry<TProfile>,
  key: string,
): boolean {
  if (entry.kind === "cards") return entry.items.some((item) => item.key === key);
  return entry.kind === "item" && entry.key === key;
}
