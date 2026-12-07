import { describe, expect, it } from "vitest";
import { availableStarterTriggerConnections } from "./starter-trigger.js";

describe("starter trigger connections", () => {
  it("returns only concrete connections that can back the generated trigger", () => {
    expect(
      availableStarterTriggerConnections(
        {
          github: [
            {
              slug: "github-getluna",
              accountLogin: "getluna",
              accountType: "Organization",
              repositories: ["getluna/luna"],
            },
          ],
          slack: [{ slug: "luna", teamName: "Luna" }],
          daemons: [],
          linear: [],
        },
        "getluna/luna",
      ),
    ).toEqual([
      {
        id: "github:getluna/luna",
        label: "GitHub — getluna/luna",
        provider: "github",
        filters: { connection: "github-getluna", repo: "getluna/luna" },
      },
      {
        id: "slack:luna",
        label: "Slack — Luna",
        provider: "slack",
        filters: { connection: "luna" },
      },
    ]);
  });

  it("does not offer GitHub when the current repository is not connected", () => {
    expect(
      availableStarterTriggerConnections(
        {
          github: [
            {
              slug: "github-getluna",
              accountLogin: "getluna",
              accountType: "Organization",
              repositories: ["getluna/hub"],
            },
          ],
          slack: [],
          daemons: [],
          linear: [],
        },
        "getluna/luna",
      ),
    ).toEqual([]);
  });
});
