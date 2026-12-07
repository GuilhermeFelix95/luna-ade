import { describe, expect, it } from "vitest";

import { i18n } from "@/i18n/i18next";
import { getTurnDurationLabel } from "./assistant-turn-footer-label";

describe("getTurnDurationLabel", () => {
  it("says how long the turn worked", async () => {
    const previousLanguage = i18n.language;
    await i18n.changeLanguage("en");
    try {
      expect(getTurnDurationLabel(14_000, i18n.t)).toBe("Done in 14s");
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it("reads in the active app language", async () => {
    await i18n.changeLanguage("fr");
    try {
      expect(getTurnDurationLabel(14_000, i18n.t)).toBe("A travaillé pendant 14s");
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});
