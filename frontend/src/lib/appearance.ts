// User appearance preferences (color mode, font size and font family) stored locally.

export const THEME_MODES = ['auto', 'light', 'dark'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const DEFAULT_FONT_SIZE = 14;
export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 20;

export const FONT_OPTIONS = [
  {
    value: 'inter',
    label: 'Inter (padrão)',
    css: "'Inter', 'Ubuntu Sans', Cantarell, system-ui, sans-serif",
  },
  { value: 'system', label: 'Sistema', css: 'system-ui, -apple-system, Cantarell, sans-serif' },
  {
    value: 'mono',
    label: 'Monoespaçada',
    css: "'JetBrains Mono', 'Fira Code', ui-monospace, monospace",
  },
  { value: 'serif', label: 'Serif', css: "Georgia, 'Liberation Serif', serif" },
] as const;

export type FontChoice = (typeof FONT_OPTIONS)[number]['value'];

const THEME_MODE_KEY = 'luna.themeMode';
const SIZE_KEY = 'luna.fontSize';
const FAMILY_KEY = 'luna.fontFamily';

export function loadThemeMode(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): ThemeMode {
  const raw = storage?.getItem(THEME_MODE_KEY);
  return THEME_MODES.includes(raw as ThemeMode) ? (raw as ThemeMode) : 'auto';
}

export function applyThemeMode(
  mode: ThemeMode,
  root: Pick<HTMLElement, 'setAttribute' | 'removeAttribute'> | undefined = typeof document !==
  'undefined'
    ? document.documentElement
    : undefined,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
) {
  const valid: ThemeMode = THEME_MODES.includes(mode) ? mode : 'auto';
  if (valid === 'auto') {
    root?.removeAttribute('data-theme');
  } else {
    root?.setAttribute('data-theme', valid);
  }
  storage?.setItem(THEME_MODE_KEY, valid);
}

export function loadFontSize(): number {
  const raw = Number(localStorage.getItem(SIZE_KEY));
  if (!Number.isFinite(raw)) return DEFAULT_FONT_SIZE;
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(raw)));
}

export function loadFontFamily(): FontChoice {
  const raw = localStorage.getItem(FAMILY_KEY);
  return FONT_OPTIONS.some((o) => o.value === raw) ? (raw as FontChoice) : 'inter';
}

export function applyFont(size: number, family: FontChoice) {
  const clamped = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)));
  const entry = FONT_OPTIONS.find((o) => o.value === family) ?? FONT_OPTIONS[0];
  document.documentElement.style.setProperty('--font-size', `${clamped}px`);
  document.documentElement.style.setProperty('--font-family', entry.css);
  localStorage.setItem(SIZE_KEY, String(clamped));
  localStorage.setItem(FAMILY_KEY, entry.value);
}

export function initAppearance() {
  applyThemeMode(loadThemeMode());
  applyFont(loadFontSize(), loadFontFamily());
}
