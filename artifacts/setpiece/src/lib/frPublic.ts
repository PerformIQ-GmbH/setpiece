import { LANG } from './i18n';

// Keep plan names intact and translate only the fixed labels from team-plan.
export function localPlan(label: string): string {
  if (LANG !== 'fr') return label;
  return label.replace(/^Kostenlos/, 'Gratuit').replace(' · Gratiszugang', ' · Accès gratuit').replace(' · Pilot', ' · Essai');
}
