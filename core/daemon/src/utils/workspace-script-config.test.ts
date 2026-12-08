import { describe, expect, it } from "vitest";
import { getScriptConfigs } from "./workspace-script-config.js";

describe("workspace script configuration", () => {
  it("keeps configured commands and service ports while ignoring invalid entries", () => {
    const scripts = getScriptConfigs({
      scripts: {
        build: { command: " npm run build " },
        web: { type: "service", command: "npm start", port: 3000 },
        empty: { command: " " },
      },
    });
    expect([...scripts]).toEqual([
      ["build", { command: "npm run build" }],
      ["web", { type: "service", command: "npm start", port: 3000 }],
    ]);
  });
});
