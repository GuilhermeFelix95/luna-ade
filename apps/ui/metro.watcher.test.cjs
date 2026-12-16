const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");
const { resolver } = require("./metro.config.cjs");
const FallbackWatcher = require("node:module").createRequire(require.resolve("@expo/cli"))(
  "@expo/metro-file-map/build/watchers/FallbackWatcher",
).default;

async function measure(t, ignored) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "metro-desktop-"));
  const root = path.join(temp, "packages", "desktop");
  const state = path.join(root, ".dev", "luna-home", "terminal-worker");
  const source = path.join(root, "source.ts");
  const watcher = new FallbackWatcher(root, {
    ignored,
    included: {
      extensions: new Set(resolver.sourceExts),
      basenames: new Set(["package.json"]),
      basenamePrefixes: [],
    },
  });
  const errors = [];
  const rows = [];
  let queries = 0;
  let directories = 0;
  let edits = 0;
  const events = new Set();
  watcher.onError((error) => errors.push(error));
  watcher.onFileEvent(({ relativePath }) => {
    if (relativePath === "source.ts") edits++;
    if (relativePath.endsWith(".json")) events.add(relativePath);
  });

  async function phase(name, action) {
    events.clear();
    queries = 0;
    const start = process.cpuUsage();
    await action();
    const { user, system } = process.cpuUsage(start);
    rows.push({
      name,
      directories,
      queries,
      files: events.size,
      cpuMs: (user + system) / 1000,
    });
  }

  try {
    fs.mkdirSync(state, { recursive: true });
    fs.writeFileSync(source, "export default 0");
    const files = Array.from({ length: 300 }, (_, i) => path.join(state, i + ".json"));
    for (const file of files) fs.writeFileSync(file, "{}");

    for (const api of [fs, fs.promises]) {
      const original = api.lstat;
      t.mock.method(api, "lstat", (file, ...args) => {
        if (file.startsWith(state + path.sep)) queries++;
        return original(file, ...args);
      });
    }
    const watch = fs.watch;
    t.mock.method(fs, "watch", (...args) => {
      directories++;
      return watch(...args);
    });

    await phase("start", () => watcher.startWatching());
    await phase("idle", () => delay(1000));
    for (const [name, mutate] of [
      ["remove", (file) => fs.unlinkSync(file)],
      ["create", (file) => fs.writeFileSync(file, "{}")],
      ["edit", (file) => fs.writeFileSync(file, '{"changed":true}')],
    ]) {
      await phase(name, async () => {
        // Drain native notifications between batches to avoid Windows buffer overflow.
        for (let i = 0; i < files.length; i += 20) {
          files.slice(i, i + 20).forEach(mutate);
          await delay(10);
        }
        const previous = edits;
        fs.writeFileSync(source, 'export default "' + name + '"');
        const deadline = performance.now() + 5000;
        const isPending = () => edits === previous || (!ignored && events.size < files.length);
        while (isPending() && performance.now() < deadline) {
          await delay(25);
        }
        assert.ok(edits > previous, name + " missed source edit");
        await delay(200);
      });
    }
    assert.deepEqual(errors, []);
    t.diagnostic(JSON.stringify({ blocked: !!ignored, rows }));
    return rows;
  } finally {
    t.mock.restoreAll();
    try {
      await watcher.stopWatching();
    } finally {
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

test("Metro skips desktop runtime files during traversal and live changes", async (t) => {
  const before = await measure(t, null);
  const after = await measure(t, resolver.blockList);
  assert.ok(before[0].queries >= 300);
  assert.ok(before[0].directories > after[0].directories);
  for (const row of before.slice(2)) assert.equal(row.files, 300, row.name);
  for (const row of after) {
    assert.equal(row.queries, 0, row.name);
    assert.equal(row.files, 0, row.name);
  }
});
