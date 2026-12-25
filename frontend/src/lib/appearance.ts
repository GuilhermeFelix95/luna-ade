// User appearance preferences (font size and font family) stored locally.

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

const SIZE_KEY = 'luna.fontSize';
const FAMILY_KEY = 'luna.fontFamily';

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
  applyFont(loadFontSize(), loadFontFamily());
}
