import { LANG } from './i18n.ts';

/** Keep existing demo and editor copy for the original locales. */
export function localText(original: string, french: string): string {
  return LANG === 'fr' ? french : original;
}
