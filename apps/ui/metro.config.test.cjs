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
