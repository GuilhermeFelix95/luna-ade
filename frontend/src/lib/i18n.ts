export type Locale = 'pt-BR' | 'en';

// detectLocale follows the system/browser language: English when it starts with
// "en", Portuguese (Brazil) otherwise.
export function detectLocale(lang?: string): Locale {
  const value = (
    lang ?? (typeof navigator !== 'undefined' ? navigator.language : '')
  ).toLowerCase();
  return value.startsWith('en') ? 'en' : 'pt-BR';
}

export const locale: Locale = detectLocale();
