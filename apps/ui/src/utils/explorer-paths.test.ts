import { describe, expect, it } from "vitest";
import { buildAbsoluteExplorerPath } from "./explorer-paths";

describe("buildAbsoluteExplorerPath", () => {
  it("builds a POSIX absolute path from a relative explorer path", () => {
    expect(
      buildAbsoluteExplorerPath({
        workspaceRoot: "/workspaces/luna",
        entryPath: "apps/ui/src/components/file-explorer-pane.tsx",
      }),
    ).toBe("/workspaces/luna/apps/ui/src/components/file-explorer-pane.tsx");
  });

  it("returns workspace root when entry path points to explorer root", () => {
    expect(
      buildAbsoluteExplorerPath({
        workspaceRoot: "/workspaces/luna",
        entryPath: ".",
      }),
    ).toBe("/workspaces/luna");
  });

  it.each(["/", "C:\\", "C:/"])("keeps the filesystem root %s absolute", (root) => {
    expect(buildAbsoluteExplorerPath({ workspaceRoot: root, entryPath: "." })).toBe(root);
  });

  it("trims trailing separators from workspace root before joining", () => {
    expect(
      buildAbsoluteExplorerPath({
        workspaceRoot: "/workspaces/luna/",
        entryPath: "README.md",
      }),
    ).toBe("/workspaces/luna/README.md");
  });

  it("builds a Windows absolute path with backslash separators", () => {
    expect(
      buildAbsoluteExplorerPath({
        workspaceRoot: "C:\\repo\\luna",
        entryPath: "apps/ui/src/components/file-explorer-pane.tsx",
      }),
    ).toBe("C:\\repo\\luna\\packages\\app\\src\\components\\file-explorer-pane.tsx");
  });

  it("passes through an already-absolute entry path", () => {
    expect(
      buildAbsoluteExplorerPath({
        workspaceRoot: "/workspaces/luna",
        entryPath: "/tmp/another/location.txt",
      }),
    ).toBe("/tmp/another/location.txt");
  });
});
