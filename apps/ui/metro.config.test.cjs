const assert = require("node:assert/strict");
const { test } = require("node:test");
const { resolver } = require("./metro.config.cjs");

test("Metro ignores desktop runtime data but watches source edits", () => {
  for (const separator of ["/", "\\"]) {
    for (const prefix of ["", "C:/work/packages/desktop/"]) {
      const blocked = (file) => resolver.blockList.test((prefix + file).replaceAll("/", separator));
      for (const file of [".dev", ".dev/luna-home/luna.pid", ".dev/user-data/cache.json"]) {
        assert.equal(blocked(file), true, prefix + file);
      }
      for (const file of ["src/main.ts", ".development.ts", "src/config.dev.ts"]) {
        assert.equal(blocked(file), false, prefix + file);
      }
    }
  }
});

test("portal resolution is shared by app and dependency imports", () => {
  const paths = [];
  const context = {
    originModulePath: "C:/different/worktree/caller.ts",
    resolveRequest: (ctx, name, platform) => {
      paths.push([ctx.originModulePath, name, platform]);
      return { type: "empty" };
    },
  };
  resolver.resolveRequest(context, "@gorhom/portal", "web");
  resolver.resolveRequest(
    { ...context, originModulePath: "C:/other/node_modules/caller.ts" },
    "@gorhom/portal",
    "web",
  );
  assert.deepEqual(paths[0], paths[1]);
});

test("web router discovers routes from the current app checkout", () => {
  const path = require("node:path");
  const result = resolver.resolveRequest(
    { originModulePath: path.join(__dirname, "src", "root-app.tsx") },
    "expo-router/_ctx",
    "web",
  );
  assert.deepEqual(result, {
    type: "sourceFile",
    filePath: path.join(__dirname, "src", "router-context.web.js"),
  });
});
