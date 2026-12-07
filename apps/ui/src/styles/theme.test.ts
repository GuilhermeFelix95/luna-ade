import { describe, expect, it } from "vitest";
import {
  darkPureBlackTheme,
  darkTheme,
  FONT_SIZE,
  getNextThemePreference,
  lightTheme,
  REGISTERED_THEMES,
  THEME_OPTIONS,
} from "./theme";

describe("Typography scale", () => {
  it("names 14px as the default interface tier", () => {
    expect(FONT_SIZE).toEqual({
      code: 12,
      content: 15,
      sm: 12,
      base: 14,
      lg: 16,
      xl: 18,
      "2xl": 20,
      "3xl": 22,
      "4xl": 26,
    });
  });
});

describe("Theme catalog", () => {
  it("registers the system light and dark aliases required by adaptive themes", () => {
    expect(REGISTERED_THEMES.light).toBe(lightTheme);
    expect(REGISTERED_THEMES.dark).toBe(darkPureBlackTheme);
  });

  it("owns the picker and shortcut order", () => {
    expect(THEME_OPTIONS.map((option) => option.name)).toEqual([
      "pureBlack",
      "light",
      "auto",
      "gtaViDark",
      "gtaViLight",
    ]);
    expect(getNextThemePreference("pureBlack")).toBe("light");
    expect(getNextThemePreference("light")).toBe("auto");
    expect(getNextThemePreference("auto")).toBe("pureBlack");
  });

  it("registers the GTA VI palettes as independent dark and light themes", () => {
    expect(REGISTERED_THEMES.gtaViDark.colors.surface0).toBe("#130f20");
    expect(REGISTERED_THEMES.gtaViDark.colors.surface1).toBe("#1c1528");
    expect(REGISTERED_THEMES.gtaViDark.colors.accent).toBe("#f65bb9");
    expect(REGISTERED_THEMES.gtaViDark.colors.primary).toBe("#f65bb9");
    expect(REGISTERED_THEMES.gtaViDark.colors.primaryForeground).toBe("#230d23");
    expect(REGISTERED_THEMES.gtaViDark.colors.surfaceCard).toBe("#241a32");
    expect(REGISTERED_THEMES.gtaViLight.colors.surface0).toBe("#fff7f3");
    expect(REGISTERED_THEMES.gtaViLight.colors.surface1).toBe("#fffaf8");
    expect(REGISTERED_THEMES.gtaViLight.colors.surfaceCard).toBe("#fffaf8");
    expect(REGISTERED_THEMES.gtaViLight.colors.foregroundExtraMuted).toBe("#80677d");
    expect(getNextThemePreference("gtaViDark")).toBe("gtaViLight");
    expect(getNextThemePreference("gtaViLight")).toBe("gtaViDark");
  });
});

describe("Pure black theme", () => {
  it("uses a pure black application and terminal background", () => {
    expect(darkPureBlackTheme.colors.surface0).toBe("#000000");
    expect(darkPureBlackTheme.colors.background).toBe("#000000");
    expect(darkPureBlackTheme.colors.terminal.background).toBe("#000000");
  });

  it("uses an inverted white primary and keeps success green", () => {
    expect(darkPureBlackTheme.colors.accent).toBe("#ffffff");
    expect(darkPureBlackTheme.colors.accentForeground).toBe("#000000");
    expect(darkPureBlackTheme.colors.success).toBe("#22c55e");
  });

  it("steps its sidebar hover and selection off the black sidebar", () => {
    expect(darkPureBlackTheme.colors.surfaceSidebar).toBe("#050505");
    expect(darkPureBlackTheme.colors.surfaceSidebarHover).not.toBe("#050505");
    expect(darkPureBlackTheme.colors.surfaceSidebarSelected).not.toBe(
      darkPureBlackTheme.colors.surfaceSidebarHover,
    );
  });

  it("keeps ANSI black output readable on its zero-luminance terminal background", () => {
    expect(darkPureBlackTheme.colors.terminal.black).toBe("#595959");
    expect(darkPureBlackTheme.colors.terminal.brightBlack).toBe("#8a8a8a");
  });
});

// Hover and selected are derived from the sidebar color. The values the default themes had when
// they were picked by eye are the reference: derivation lands within a few RGB units of them.
describe("Sidebar interaction surfaces", () => {
  function expectWithin(actual: string, expected: string, units: number) {
    const channels = (hex: string) =>
      [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    const expectedChannels = channels(expected);
    channels(actual).forEach((channel, index) => {
      expect(Math.abs(channel - expectedChannels[index])).toBeLessThanOrEqual(units);
    });
  }

  it("derives Light hover and selection from the slate sidebar", () => {
    expect(lightTheme.colors.surfaceSidebar).toBe("#f1f5f9");
    expectWithin(lightTheme.colors.surfaceSidebarHover, "#e2e8f0", 8);
    expectWithin(lightTheme.colors.surfaceSidebarSelected, "#cbd5e1", 12);
  });

  it("keeps Dark hover and selection where they were", () => {
    expectWithin(darkTheme.colors.surfaceSidebarHover, "#1e2120", 2);
    expectWithin(darkTheme.colors.surfaceSidebarSelected, "#272a29", 2);
  });
});

describe("Built-in light theme", () => {
  it("preserves its authored aliases and terminal contrast through the semantic builder", () => {
    expect(lightTheme.colors).toMatchObject({
      primary: "#000000",
      primaryForeground: "#ffffff",
      destructiveForeground: "#f8fafc",
      terminal: {
        black: "#0f172a",
        brightBlack: "#3f3f46",
      },
    });
  });
});
