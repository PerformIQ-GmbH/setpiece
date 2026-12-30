import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { getListMatchdaysQueryKey, useUpdateMatchday } from '@workspace/api-client-react';
import type { Matchday, UpdateMatchdayBody } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { describeError } from '@/lib/apiErrors';
import { localText } from '@/lib/frEditor';
import { opponentKey } from '@/lib/outcomes';

const formOf = (m: Matchday) => ({ title: m.title, opponent: m.opponent ?? '', date: m.date?.slice(0, 10) ?? '', notes: m.notes ?? '' });
const label = 'text-xs text-muted-foreground uppercase font-bold tracking-wider';
const input = 'w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none';

export function MatchdayEditDialog({ teamId, matchday, onSaved }: { teamId: string; matchday: Matchday; onSaved: () => void }) {
  const update = useUpdateMatchday();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState(() => formOf(matchday));
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');

  const show = () => {
    const current = formOf(matchday);
    setInitial(current);
    setForm(current);
    setError('');
    setOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) {
      setError(localText('Der Spieltag braucht einen Titel.', 'Le match doit avoir un titre.'));
      return;
    }
    // Only what changed: line-up, marking and another coach's edits stay untouched.
    const data: UpdateMatchdayBody = {};
    if (title !== initial.title) data.title = title;
    for (const field of ['opponent', 'date', 'notes'] as const) {
      if (form[field] !== initial[field]) data[field] = form[field].trim() || null;
    }
    setError('');
    if (Object.keys(data).length > 0) {
      try {
        await update.mutateAsync({ teamId, matchdayId: matchday.id, data });
      } catch (err) {
        setError(describeError(err, localText('Der Spieltag konnte nicht gespeichert werden. Prüfe die Verbindung und versuche es nochmals.', 'Impossible d’enregistrer le match. Vérifie ta connexion et réessaie.')));
        return;
      }
      void queryClient.invalidateQueries({ queryKey: getListMatchdaysQueryKey(teamId) });
      onSaved();
    }
    setOpen(false);
  };

  const markingOutdated = !!matchday.squad?.marking?.length && opponentKey(form.opponent) !== opponentKey(initial.opponent);

  return (
    <>
      <Button variant="ghost" size="icon" onClick={show} aria-label={localText('Spieltag bearbeiten', 'Modifier le match')} className="h-10 w-10 shrink-0 rounded-xl text-muted-foreground hover:text-white">
        <Pencil className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-card border-border sm:max-w-md">
          <DialogHeader><DialogTitle>{localText('Spieltag bearbeiten', 'Modifier le match')}</DialogTitle></DialogHeader>
          <form onSubmit={save} className="space-y-4 pt-2">
            <div className="space-y-1">
              <label htmlFor="matchday-title" className={label}>{localText('Match Title', 'Titre du match')}</label>
              <input id="matchday-title" required maxLength={255} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className={input} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="matchday-opponent" className={label}>{localText('Opponent', 'Adversaire')}</label>
                <input id="matchday-opponent" maxLength={255} value={form.opponent} onChange={e => setForm({ ...form, opponent: e.target.value })} className={input} />
              </div>
              <div className="space-y-1">
                <label htmlFor="matchday-date" className={label}>{localText('Date', 'Date')}</label>
                <input id="matchday-date" type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className={input} />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="matchday-notes" className={label}>{localText('Notes', 'Notes')}</label>
              <textarea id="matchday-notes" rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className={`${input} resize-none`} />
            </div>
            {markingOutdated && <p className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-200">{localText('Die zugeordneten Gegenspieler gehören noch zum bisherigen Gegner. Prüfe die Nummern nach dem Speichern.', 'Les adversaires attribués correspondent encore à l’ancien adversaire. Vérifie les numéros après l’enregistrement.')}</p>}
            {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
            <Button type="submit" className="w-full" disabled={update.isPending}>{localText('Save Changes', 'Enregistrer')}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
