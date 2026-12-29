import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getListShareLinksQueryKey } from '@workspace/api-client-react';
import { Check, Copy, Loader2, Share2 } from 'lucide-react';
import { Failure, linkErrorText } from '@/components/editor/SendToPlayersDialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { copyText } from '@/lib/copyText';
import { localText } from '@/lib/frEditor';
import { LANG } from '@/lib/i18n';
import { ensureTeamLinkUrl } from '@/lib/teamLinks';

interface Props { teamId: string; teamName: string; openCount: number }

/** Nur die Anzahl, keine Namen: Die Nachricht geht an das ganze Team. */
function reminderText(teamName: string, count: number): string {
  const team = teamName ? `${teamName}${LANG === 'fr' ? ' : ' : ': '}` : '';
  if (LANG === 'fr') return `${team}${count === 1 ? '1 joueur a encore une mission ouverte' : `${count} joueurs ont encore une mission ouverte`} pour les coups de pied arrêtés. Ouvre le lien, choisis ton nom et regarde ta mission :`;
  if (LANG === 'en') return `${team}${count === 1 ? '1 player still has an open set-piece task' : `${count} players still have open set-piece tasks`}. Open the link, choose your name and check your task:`;
  return `${team}${count === 1 ? '1 Spieler hat seine Aufgabe' : `${count} Spieler haben ihre Aufgabe`} bei den Standards noch offen. Öffne den Link, wähle deinen Namen und schau dir deine Aufgabe an:`;
}

export function RemindDialog({ open, onOpenChange, ...props }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={localText('Close', 'Fermer')} className="max-h-[calc(100dvh-1.5rem)] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl p-5 sm:max-w-md">
        <Reminder {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Reminder({ teamId, teamName, openCount }: Props) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [copyState, setCopyState] = useState<'' | 'copied' | 'failed'>('');
  const started = useRef(false);

  const load = async () => {
    setError('');
    try {
      setUrl(await ensureTeamLinkUrl(teamId));
      void queryClient.invalidateQueries({ queryKey: getListShareLinksQueryKey(teamId) });
    } catch (err) {
      setError(linkErrorText(err));
    }
  };
  useEffect(() => {
    // Ein zweiter Lauf würde einen zweiten Link anlegen.
    if (started.current) return;
    started.current = true;
    void load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const message = reminderText(teamName, openCount);
  const full = `${message} ${url}`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <>
      <DialogHeader className="pr-8 text-left">
        <DialogTitle>{localText('Reminder for the team chat', 'Rappel pour le groupe de l’équipe')}</DialogTitle>
        <DialogDescription>{localText('You send the message yourself. It contains no names, only the number of players.', 'Tu envoies le message toi-même. Il ne contient aucun nom, seulement le nombre de joueurs.')}</DialogDescription>
      </DialogHeader>
      {error ? (
        <>
          <Failure>{error}</Failure>
          <Button type="button" variant="outline" className="min-h-12" onClick={() => void load()}>{localText('Try again', 'Réessayer')}</Button>
        </>
      ) : !url ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {localText('Preparing the message…', 'Préparation du message…')}</p>
      ) : (
        <>
          <p data-testid="reminder-text" className="select-all rounded-xl bg-black/20 p-3 text-sm [overflow-wrap:anywhere]">{full}</p>
          <div className="grid gap-2">
            {canShare
              ? <Button type="button" className="min-h-12" onClick={() => void navigator.share({ title: 'SETPIECE', text: message, url }).catch(() => {})}><Share2 className="mr-2 size-4" aria-hidden="true" /> {localText('Share', 'Partager')}</Button>
              : <Button asChild className="min-h-12"><a href={`https://wa.me/?text=${encodeURIComponent(full)}`} target="_blank" rel="noreferrer noopener"><Share2 className="mr-2 size-4" aria-hidden="true" /> WhatsApp</a></Button>}
            <Button type="button" variant="outline" className="min-h-12" onClick={async () => setCopyState(await copyText(full) ? 'copied' : 'failed')}>
              {copyState === 'copied' ? <Check className="mr-2 size-4" aria-hidden="true" /> : <Copy className="mr-2 size-4" aria-hidden="true" />}
              {copyState === 'copied' ? localText('Message copied', 'Message copié') : localText('Copy message', 'Copier le message')}
            </Button>
          </div>
          {copyState === 'failed' && <Failure>{localText('Copying did not work. Press and hold the message above and copy it yourself.', 'Copie impossible. Maintiens le message ci-dessus et copie-le toi-même.')}</Failure>}
        </>
      )}
    </>
  );
}
