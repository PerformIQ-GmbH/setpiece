import { localText } from '@/lib/frEditor';
import { DATE_LOCALE } from '@/lib/i18n';
import { useState } from 'react';
import { CoachLayout } from '@/components/Layout';
import { useRoute, Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useGetTeam, useListMatchdays, useCreateMatchday, useDeleteMatchday, useGetMatchday, useListPlayers, getGetMatchdayQueryKey, getListPlayersQueryKey, getListSetPiecesQueryKey, getListShareLinksQueryKey } from '@workspace/api-client-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Calendar, ArrowRight, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { useConfirm } from '@/hooks/use-confirm';
import { useToast } from '@/hooks/use-toast';
import { describeError } from '@/lib/apiErrors';
import { MatchdayCopyFields } from '@/components/MatchdayCopyFields';
import { lastMatch } from '@/lib/matchdayCopy';
import { ShareLinkList } from '@/components/ShareLinkList';

export default function Matchdays() {
  const [, params] = useRoute('/teams/:teamId/matchdays');
  const teamId = params?.teamId || '';
  const { data: team } = useGetTeam(teamId);
  const { data: matchdays, refetch } = useListMatchdays(teamId);
  const createMatchday = useCreateMatchday();
  const deleteMatchday = useDeleteMatchday();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [form, setForm] = useState({ title: '', opponent: '', date: '', notes: '' });
  // Until the coach chooses, the last match is preselected. '' means starting empty.
  const [chosenSource, setChosenSource] = useState<string | null>(null);
  const [left, setLeft] = useState<string[]>([]);
  const sourceId = chosenSource ?? lastMatch(matchdays ?? [])?.id ?? '';
  // Always fresh: another coach may have changed the matchday or entered results.
  const source = useGetMatchday(teamId, sourceId, { query: { queryKey: getGetMatchdayQueryKey(teamId, sourceId), enabled: open && !!sourceId, staleTime: 0 } });
  const { data: players } = useListPlayers(teamId, undefined, { query: { queryKey: getListPlayersQueryKey(teamId), enabled: open } });

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title || (sourceId && !source.data) || queryClient.isMutating({ mutationKey: ['createMatchday'] })) return;
    setCreateError('');
    try {
      await createMatchday.mutateAsync({ teamId, data: { ...form, date: form.date || undefined, notes: form.notes || undefined,
        copyFrom: source.data && { matchdayId: sourceId, setPieceIds: source.data.setPieces.map(piece => piece.id).filter(id => !left.includes(id)) } } });
    } catch (err) {
      setCreateError(describeError(err, localText("Der Spieltag konnte nicht gespeichert werden. Prüfe die Verbindung und versuche es nochmals.", "Impossible d’enregistrer le match. Vérifie ta connexion et réessaie."), localText("Lösche einen nicht mehr benötigten Spieltag oder wechsle unter «Preise» auf einen grösseren Plan.", "Supprime un ancien match ou change d’offre dans les tarifs.")));
      return;
    }
    setOpen(false);
    setForm({ title: '', opponent: '', date: '', notes: '' });
    setChosenSource(null);
    setLeft([]);
    refetch();
    void queryClient.invalidateQueries({ queryKey: getListSetPiecesQueryKey(teamId) });
  };

  return (
    <CoachLayout teamId={teamId} teamName={team?.name}>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">{localText("Matchdays", "Matchs")}</h1>
          <p className="text-muted-foreground text-sm mt-1">{localText("Manage your match packs", "Gère tes dossiers de match")}</p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4 mr-2" /> {localText("New Matchday", "Nouveau match")}
        </Button>
      </div>

      {matchdays?.length === 0 ? (
        <Card className="bg-card border-border border-dashed">
          <CardContent className="p-8 text-center">
            <Calendar className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">{localText("No matchdays yet. Create one to start building your match pack.", "Aucun match pour le moment. Crée un match pour préparer ton dossier.")}</p>
            <Button size="sm" className="mt-4" onClick={() => setOpen(true)}><Plus className="h-4 w-4 mr-2" /> {localText("Create Matchday", "Créer un match")}</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {matchdays?.map((m, idx) => (
            <motion.div key={m.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.05 }}>
              <Card className="bg-card border-border hover:border-primary/30 transition-all group">
                <CardContent className="p-5 flex items-center justify-between">
                  <Link href={`/teams/${teamId}/matchdays/${m.id}`} className="flex-1">
                    <div className="cursor-pointer">
                      <h3 className="font-bold text-base text-white group-hover:text-primary transition-colors">{m.title}</h3>
                      <p className="text-sm text-muted-foreground mt-1">
                        {m.opponent ? `${localText('vs', 'contre')} ${m.opponent}` : localText("Opponent TBD", "Adversaire à définir")}
                        {m.date && ` · ${new Date(m.date).toLocaleDateString(DATE_LOCALE)}`}
                      </p>
                    </div>
                  </Link>
                  <div className="flex items-center gap-2">
                    <Link href={`/teams/${teamId}/matchdays/${m.id}`}>
                      <Button variant="outline" size="sm" className="text-xs">{localText("Manage", "Gérer")} <ArrowRight className="h-3 w-3 ml-1" /></Button>
                    </Link>
                    <Button variant="ghost" size="icon" aria-label={localText(`«${m.title}» löschen`, `Supprimer « ${m.title} »`)} className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={async () => {
                      const ok = await confirm({
                        title: localText("Spieltag löschen?", "Supprimer le match ?"),
                        description: localText(`«${m.title}» wird endgültig gelöscht. Spielerlinks und QR-Codes dieses Spieltags funktionieren danach nicht mehr.`, `« ${m.title} » sera supprimé définitivement. Les liens joueurs et les codes QR de ce match ne fonctionneront plus.`),
                        confirmText: localText("Löschen", "Supprimer"),
                        cancelText: localText("Abbrechen", "Annuler"),
                        destructive: true,
                      });
                      if (!ok) return;
                      try {
                        await deleteMatchday.mutateAsync({ teamId, matchdayId: m.id });
                      } catch (err) {
                        toast({ title: localText('Spieltag nicht gelöscht', 'Match non supprimé'), description: describeError(err, localText('Prüfe die Verbindung und versuche es nochmals.', 'Vérifie ta connexion et réessaie.')), variant: 'destructive' });
                        return;
                      }
                      refetch();
                      void queryClient.invalidateQueries({ queryKey: getListShareLinksQueryKey(teamId) });
                    }}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <div className="mt-8"><ShareLinkList teamId={teamId} /></div>

      <Dialog open={open} onOpenChange={next => { setOpen(next); setCreateError(''); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto bg-card border-border sm:max-w-md">
          <DialogHeader><DialogTitle>{localText("Create Matchday", "Créer un match")}</DialogTitle></DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4 pt-2">
            <div className="space-y-1">
              <label htmlFor="matchday-title" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Match Title", "Titre du match")}</label>
              <input id="matchday-title" required value={form.title} onChange={e => setForm({...form, title: e.target.value})} placeholder={localText("e.g. Round 12 vs City", "p. ex. Journée 12 contre FC Exemple")} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="matchday-opponent" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Opponent", "Adversaire")}</label>
                <input id="matchday-opponent" value={form.opponent} onChange={e => setForm({...form, opponent: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
              <div className="space-y-1">
                <label htmlFor="matchday-date" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Date", "Date")}</label>
                <input id="matchday-date" type="date" value={form.date} onChange={e => setForm({...form, date: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="matchday-notes" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Notes", "Notes")}</label>
              <textarea id="matchday-notes" rows={2} value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none resize-none" />
            </div>
            {!!matchdays?.length && <MatchdayCopyFields matchdays={matchdays} sourceId={sourceId} onSourceChange={id => { setChosenSource(id); setLeft([]); }}
              source={sourceId ? source.data : undefined} failed={source.isError && !source.data} players={players ?? []} left={left} onLeftChange={setLeft} />}
            {createError && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{createError}</p>}
            <Button type="submit" className="w-full" disabled={createMatchday.isPending || (!!sourceId && !source.data)}>{localText("Create Matchday", "Créer un match")}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </CoachLayout>
  );
}
