import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getCheckoutIdentity, getCheckoutStatus } from "./checkout-git.js";
import { CheckoutReadSession } from "./checkout-read-session.js";
import { writeLunaWorktreeMetadata } from "./worktree-metadata.js";
import { createWorktree } from "./worktree.js";
import { startGitCommandMetrics, stopGitCommandMetrics } from "./run-git-command.js";

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd, stdio: "ignore" });
}

describe("getCheckoutIdentity", () => {
  let tempDir: string;
  let lunaHome: string;
  let repoDir: string;
  let linkedDir: string;
  let plainDir: string;

  beforeEach(() => {
    tempDir = realpathSync(mkdtempSync(join(tmpdir(), "checkout-identity-")));
    lunaHome = join(tempDir, "luna-home");
    repoDir = join(tempDir, "repo");
    linkedDir = join(tempDir, "linked");
    plainDir = join(tempDir, "plain");
    mkdirSync(lunaHome);
    mkdirSync(repoDir);
    mkdirSync(plainDir);
    git(repoDir, "init", "-b", "main");
    git(repoDir, "config", "user.email", "test@test.com");
    git(repoDir, "config", "user.name", "Test");
    writeFileSync(join(repoDir, "tracked.txt"), "tracked\n");
    git(repoDir, "add", ".");
    git(repoDir, "commit", "-m", "initial");
    git(repoDir, "remote", "add", "origin", "https://github.com/acme/widgets.git");
    git(repoDir, "worktree", "add", "-b", "feature", linkedDir);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("reports the same identity as the full status for a checkout, linked and Luna worktrees and a plain folder", async () => {
    const lunaWorktree = await createWorktree({
      cwd: repoDir,
      worktreeSlug: "alpha",
      source: { kind: "branch-off", baseBranch: "main", branchName: "alpha" },
      lunaHome,
    });
    for (const cwd of [repoDir, linkedDir, lunaWorktree.worktreePath]) {
      const status = await getCheckoutStatus(cwd, { lunaHome });
      const identity = await getCheckoutIdentity(cwd, { lunaHome });
      if (!status.isGit) throw new Error(`${cwd} should be a git checkout`);
      expect(identity).toEqual({
        isGit: true,
        repoRoot: status.repoRoot,
        mainRepoRoot: status.mainRepoRoot,
        currentBranch: status.currentBranch,
        remoteUrl: status.remoteUrl,
        isLunaOwnedWorktree: status.isLunaOwnedWorktree,
      });
    }
    const mainRepoRoot = await realpath(repoDir);
    expect(await getCheckoutIdentity(linkedDir, { lunaHome })).toMatchObject({
      currentBranch: "feature",
      mainRepoRoot,
    });
    expect(await getCheckoutIdentity(lunaWorktree.worktreePath, { lunaHome })).toMatchObject({
      isLunaOwnedWorktree: true,
      mainRepoRoot,
    });
    expect(await getCheckoutIdentity(plainDir, { lunaHome })).toEqual({ isGit: false });
  });

  it("reads Git worktree registration once for all marked worktrees in a batch", async () => {
    const second = join(tempDir, "second");
    git(repoDir, "worktree", "add", "-b", "second", second);
    await writeLunaWorktreeMetadata(linkedDir, { baseRefName: "main" });
    await writeLunaWorktreeMetadata(second, { baseRefName: "main" });

    const readSession = new CheckoutReadSession();
    startGitCommandMetrics();
    try {
      const checkouts = await Promise.all([
        getCheckoutIdentity(linkedDir, { lunaHome, readSession }),
        getCheckoutIdentity(second, { lunaHome, readSession }),
      ]);
      expect(checkouts).toMatchObject([
        { isGit: true, currentBranch: "feature", isLunaOwnedWorktree: true },
        { isGit: true, currentBranch: "second", isLunaOwnedWorktree: true },
      ]);
      const worktreeLists = stopGitCommandMetrics().commands.filter(
        (command) => command.args[0] === "worktree" && command.args[1] === "list",
      );
      expect(worktreeLists).toHaveLength(1);
    } finally {
      stopGitCommandMetrics();
    }
  });

  it("shares worktree registration and main checkout discovery in a bare repository", async () => {
    const bare = join(tempDir, "shared.git");
    const main = join(tempDir, "main");
    const first = join(tempDir, "first");
    const second = join(tempDir, "second");
    git(repoDir, "clone", "--bare", repoDir, bare);
    git(bare, "worktree", "add", main, "main");
    git(bare, "worktree", "add", "-b", "first", first);
    git(bare, "worktree", "add", "-b", "second", second);
    await writeLunaWorktreeMetadata(first, { baseRefName: "main" });
    await writeLunaWorktreeMetadata(second, { baseRefName: "main" });

    const readSession = new CheckoutReadSession();
    startGitCommandMetrics();
    try {
      const checkouts = await Promise.all(
        [main, first, second].map((cwd) => getCheckoutIdentity(cwd, { lunaHome, readSession })),
      );
      const mainRepoRoot = await realpath(main);
      expect(checkouts).toMatchObject([
        { currentBranch: "main", isLunaOwnedWorktree: false, mainRepoRoot: null },
        { currentBranch: "first", isLunaOwnedWorktree: true },
        { currentBranch: "second", isLunaOwnedWorktree: true },
      ]);
      for (const checkout of checkouts.slice(1)) {
        if (!checkout.isGit || !checkout.mainRepoRoot) {
          throw new Error("Expected bare worktree checkout to report mainRepoRoot");
        }
        expect(realpathSync.native(checkout.mainRepoRoot)).toBe(mainRepoRoot);
      }
      const worktreeLists = stopGitCommandMetrics().commands.filter(
        (command) => command.args[0] === "worktree" && command.args[1] === "list",
      );
      expect(worktreeLists).toHaveLength(1);
    } finally {
      stopGitCommandMetrics();
    }
  });

  it("never scans the working tree or compares commits", async () => {
    startGitCommandMetrics();
    await getCheckoutIdentity(repoDir, { lunaHome });
    await getCheckoutIdentity(linkedDir, { lunaHome });
    const verbs = stopGitCommandMetrics().commands.map((command) => command.args[0]);

    expect(verbs.length).toBeGreaterThan(0);
    expect(
      verbs.filter((verb) => ["status", "ls-files", "rev-list", "diff"].includes(verb)),
    ).toEqual([]);
  });
});
