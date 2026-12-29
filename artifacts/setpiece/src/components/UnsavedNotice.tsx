import { localText } from '@/lib/frEditor';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthUserEnvelope } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';

/** Statt der Seite, solange hier eine ungespeicherte Zeichnung liegt und ihr Konto nicht angemeldet ist. Der Sprung zur Anmeldung lädt die App neu und würde sie verwerfen. */
export function UnsavedNotice({ auth }: { auth?: AuthUserEnvelope }) {
  const queryClient = useQueryClient();
  return (
    <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background p-8 text-center text-foreground">
      <h1 className="text-lg font-bold">{auth ? localText('Bitte neu anmelden', 'Reconnecte-toi') : localText('Keine Verbindung', 'Pas de connexion')}</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {localText('Eine Zeichnung ist noch nicht gespeichert. Wenn du diese Seite schliesst, geht sie verloren.', 'Un schéma n’est pas encore enregistré. Si tu fermes cette page, il sera perdu.')}{' '}
        {auth ? localText('Melde dich in einem neuen Tab mit demselben Konto an und tippe dann hier auf «Weiter».', 'Connecte-toi au même compte dans un nouvel onglet, puis touche « Continuer » ici.') : localText('Prüfe deine Internetverbindung und tippe auf «Weiter».', 'Vérifie ta connexion internet et touche « Continuer ».')}
      </p>
      <div className="flex gap-2">
        {auth && <Button asChild variant="outline"><a href={`${import.meta.env.BASE_URL}login`} target="_blank" rel="noopener">{localText('Anmelden', 'Se connecter')}</a></Button>}
        <Button onClick={() => void queryClient.invalidateQueries()}>{localText('Weiter', 'Continuer')}</Button>
      </div>
    </div>
  );
}
