import { LANG, t } from './i18n.ts';

/** Older callers pass English, newer ones German. `t` turns the English ones into German for the German app. */
export function localText(original: string, french: string): string {
  return LANG === 'fr' ? french : t(original);
}
