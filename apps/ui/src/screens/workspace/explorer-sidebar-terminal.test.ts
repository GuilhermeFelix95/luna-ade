import { describe, expect, it } from "vitest";
import { resolveSidebarTerminalAction } from "./explorer-sidebar-terminal";

describe("resolveSidebarTerminalAction", () => {
  it("selects an existing terminal tab", () => {
    expect(
      resolveSidebarTerminalAction([
        { tabId: "a", kind: "files" },
        { tabId: "t1", kind: "terminal" },
      ]),
    ).toEqual({ kind: "select", tabId: "t1" });
  });

  it("creates a terminal when the pane has none", () => {
    expect(resolveSidebarTerminalAction([{ tabId: "a", kind: "files" }])).toEqual({
      kind: "create",
    });
  });

  it("does not reuse a new_tab launcher as the terminal", () => {
    expect(resolveSidebarTerminalAction([{ tabId: "n", kind: "new_tab" }])).toEqual({
      kind: "create",
    });
  });
});
