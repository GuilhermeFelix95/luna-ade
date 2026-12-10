import { describe, expect, it } from "vitest";
import * as panelSurface from "./panel-surface";

describe("PanelSurface", () => {
  it("exports the shared panel card", () => {
    expect(typeof panelSurface.PanelSurface).toBe("function");
  });
});
