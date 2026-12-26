export type Locale = 'pt-BR' | 'en';
export type LanguagePreference = 'auto' | Locale;

export const LANGUAGE_PREFERENCES: readonly LanguagePreference[] = ['auto', 'pt-BR', 'en'];

const LANGUAGE_KEY = 'luna.language';

// detectLocale follows the system/browser language: English when it starts with
// "en", Portuguese (Brazil) otherwise.
export function detectLocale(lang?: string): Locale {
  const value = (
    lang ?? (typeof navigator !== 'undefined' ? navigator.language : '')
  ).toLowerCase();
  return value.startsWith('en') ? 'en' : 'pt-BR';
}

export function loadLanguagePreference(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): LanguagePreference {
  const raw = storage?.getItem(LANGUAGE_KEY);
  return LANGUAGE_PREFERENCES.includes(raw as LanguagePreference)
    ? (raw as LanguagePreference)
    : 'auto';
}

export function saveLanguagePreference(
  pref: LanguagePreference,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): LanguagePreference {
  const valid: LanguagePreference = LANGUAGE_PREFERENCES.includes(pref) ? pref : 'auto';
  storage?.setItem(LANGUAGE_KEY, valid);
  return valid;
}

export function resolveLocale(pref: LanguagePreference = 'auto', lang?: string): Locale {
  return pref === 'auto' ? detectLocale(lang) : pref;
}

export const locale: Locale = resolveLocale(loadLanguagePreference());
