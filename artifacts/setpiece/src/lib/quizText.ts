import { LANG } from './i18n.ts';

type Question = { id: string; prompt: string; options?: Array<{ id: string; label: string }> };

const NO_RUN = 'no_run';

/** The API writes the questions in German. Ids keep their meaning, so French texts can hang on them. */
export function quizPrompt({ id, prompt }: Question, title: string): string {
  if (LANG !== 'fr') return prompt;
  switch (id) {
    case 'q1_start_zone': return `Touche ta position de départ dans « ${title} ».`;
    case 'q2_run_phase': return 'Dans quelle phase commence ta première course ?';
    case 'q2_role': return `Quel est ton rôle dans « ${title} » ?`;
    case 'q3_understand': return `As-tu compris ta mission dans « ${title} » ?`;
    // The coach's own words stay as written.
    case 'q4_coaching': return `Consigne de ton entraîneur : « ${prompt.slice(prompt.indexOf('«') + 1, prompt.lastIndexOf('»'))} » L’as-tu comprise ?`;
    default: return prompt;
  }
}

export function quizOptionLabel({ id, label }: { id: string; label: string }): string {
  return LANG === 'fr' && id === NO_RUN ? 'Aucune course n’est dessinée pour moi' : label;
}
