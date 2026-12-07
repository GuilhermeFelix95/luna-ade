import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIDEBAR_ROW_ITEMS,
  isChecksHiddenByLegacyRowItem,
  parseSidebarRowItems,
} from "./row-items";

describe("parseSidebarRowItems", () => {
  it("shows operational metadata but hides identity badges by default", () => {
    expect(DEFAULT_SIDEBAR_ROW_ITEMS).toEqual({
      branch: false,
      project: false,
      host: true,
      changeRequest: true,
      labels: true,
    });
  });

  it("applies stored overrides", () => {
    expect(parseSidebarRowItems({ labels: false })).toEqual({
      ...DEFAULT_SIDEBAR_ROW_ITEMS,
      labels: false,
    });
  });

  it("leaves items absent from storage at their default", () => {
    // An absent key takes the item's explicit product default.
    expect(parseSidebarRowItems({ host: false })).toEqual({
      ...DEFAULT_SIDEBAR_ROW_ITEMS,
      host: false,
    });
  });

  it("ignores unknown keys and non-boolean values", () => {
    expect(
      parseSidebarRowItems({ checks: false, nonsense: false, labels: null, host: false }),
    ).toEqual({ ...DEFAULT_SIDEBAR_ROW_ITEMS, host: false });
  });

  it.each([[null], [undefined], ["diff"], [42], [["labels"]]])(
    "falls back to defaults for %s",
    (value) => {
      expect(parseSidebarRowItems(value)).toEqual(DEFAULT_SIDEBAR_ROW_ITEMS);
    },
  );

  it("does not hand back the shared default object", () => {
    const parsed = parseSidebarRowItems({ labels: false });
    expect(parsed).not.toBe(DEFAULT_SIDEBAR_ROW_ITEMS);
    expect(DEFAULT_SIDEBAR_ROW_ITEMS.labels).toBe(true);
  });
});

describe("isChecksHiddenByLegacyRowItem", () => {
  it("reports the one stored shape that means checks were switched off", () => {
    expect(isChecksHiddenByLegacyRowItem({ checks: false })).toBe(true);
  });

  it.each([[{ checks: true }], [{ labels: false }], [{}], [null], ["checks"], [["checks"]]])(
    "leaves %s to the new setting's default",
    (value) => {
      expect(isChecksHiddenByLegacyRowItem(value)).toBe(false);
    },
  );
});
