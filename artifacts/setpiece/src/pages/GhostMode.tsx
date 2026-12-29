import { localText } from '@/lib/frEditor';
import { useState } from 'react';
import { CoachLayout } from '@/components/Layout';
import { PlanNotice } from '@/components/PlanNotice';
import { useRoute, Link } from 'wouter';
import { useGetTeam, useGetSetPiece, useListPlayers, usePreviewGhostSubstitution, useUpsertAssignment } from '@workspace/api-client-react';
import type {
  GhostSubstitutionResponse,
  GhostSubstitutionResponseAfterPositionsItem,
  GhostSubstitutionResponseUpdatedRoleMappingItem,
  GhostSubstitutionResponseSuitabilityHintsItem,
} from '@workspace/api-client-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Pitch } from '@/components/Pitch';
import { pitchOrientationForCategory } from '@/utils/pitchGeometry';
import { ArrowLeft, UserMinus, UserPlus, ArrowRight, AlertTriangle, CheckCircle2, Info, Check, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { describeError } from '@/lib/apiErrors';

export default function GhostMode() {
  const [, params] = useRoute('/teams/:teamId/ghost/:setPieceId');
  const teamId = params?.teamId || '';
  const setPieceId = params?.setPieceId || '';
  const { data: team } = useGetTeam(teamId);
  const { data: setPiece, isLoading, refetch } = useGetSetPiece(teamId, setPieceId);
  const { data: players } = useListPlayers(teamId);
  const ghostSub = usePreviewGhostSubstitution();
  const upsertAssignment = useUpsertAssignment();

  const [playerOut, setPlayerOut] = useState('');
  const [playerIn, setPlayerIn] = useState('');
  const [result, setResult] = useState<GhostSubstitutionResponse | null>(null);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const assignedPlayerIds = setPiece?.assignments?.map(a => a.playerId) || [];
  const assignedPlayers = players?.filter(p => assignedPlayerIds.includes(p.id)) || [];
  const availableSubs = players?.filter(p => !assignedPlayerIds.includes(p.id) && p.status === 'active') || [];

  /** Jede neue Auswahl ist eine eigene Auswechslung und braucht eine eigene Bestätigung. */
  const resetPreview = () => {
    setResult(null);
    setApplied(false);
    setApplyError(null);
  };

  const handleGhost = async () => {
    if (!playerOut || !playerIn) return;
    resetPreview();
    try {
      setResult(await ghostSub.mutateAsync({ teamId, setPieceId, data: { playerOutId: playerOut, playerInId: playerIn } }));
    } catch (err) {
      setApplyError(describeError(err, localText("Die Vorschau konnte nicht geladen werden. Bitte versuche es nochmals.", "Impossible de charger l’aperçu. Réessaie.")));
    }
  };

  const handleApply = async () => {
    if (!result) return;
    setApplying(true);
    setApplyError(null);
    try {
      // Ersatzspieler und Notizen bleiben auf dem Server erhalten, wenn sie hier fehlen.
      for (const { roleId, newPlayerId } of result.updatedRoleMapping) {
        if (roleId && newPlayerId) await upsertAssignment.mutateAsync({ teamId, setPieceId, data: { roleId, playerId: newPlayerId } });
      }
      setApplied(true);
      setPlayerOut('');
      setPlayerIn('');
    } catch (err) {
      setApplyError(describeError(err, localText("Die Auswechslung konnte nicht vollständig gespeichert werden. Bitte versuche es nochmals.", "Le remplacement n’a pas pu être enregistré en entier. Réessaie.")));
    }
    // Neue Aufstellung laden, damit die nächste Auswechslung darauf aufbaut.
    await refetch();
    setApplying(false);
  };

  const afterRoles = result?.afterPositions?.map((ap: GhostSubstitutionResponseAfterPositionsItem) => ({
    id: ap.roleId || '',
    name: ap.roleName || '',
    startPosition: ap.position,
    color: ap.isGhost ? '#3b82f6' : undefined,
  })) || [];

  if (isLoading) {
    return <CoachLayout teamId={teamId}><div className="animate-pulse h-64 bg-card rounded-2xl" /></CoachLayout>;
  }

  return (
    <CoachLayout teamId={teamId} teamName={team?.name}>
      {team?.planFeatures?.allFeatures && <PlanNotice team={team} setPieces={setPiece ? [setPiece] : undefined} />}
      <div className="flex items-center gap-3 mb-6">
        <Link href={`/teams/${teamId}/set-pieces/${setPieceId}/editor`}>
          <Button variant="ghost" size="icon" aria-label={localText("Zurück zum Editor", "Retour à l’éditeur")} className="rounded-full"><ArrowLeft className="h-5 w-5" /></Button>
        </Link>
        <div>
          <h1 className="text-2xl font-display font-bold text-white">{localText("Ghost-Ansicht", "Vue fantôme")}</h1>
          <p className="text-muted-foreground text-sm">{setPiece?.title} · {localText('Vorschau der Auswechslung', 'Aperçu du remplacement')}</p>
        </div>
      </div>

      {team?.planFeatures?.allFeatures === false ? <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="font-display text-xl font-semibold">{localText("Wechselvorschau mit Solo Coach", "Aperçu des remplacements avec Solo Coach")}</h2>
        <p className="mt-2 max-w-xl leading-relaxed text-muted-foreground">{localText("Sieh vor dem Wechsel, wer welche Aufgabe übernimmt, und speichere die Auswechslung direkt. Im Gratistarif änderst du die Zuteilung im Editor.", "Vérifie qui reprend chaque mission avant le remplacement et enregistre les changements.")}</p>
        <Button asChild className="mt-5"><Link href="/pricing">{localText("Tarife ansehen", "Voir les offres")}</Link></Button>
      </section> :
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <Card className="bg-card border-border mb-4">
            <CardContent className="p-5 space-y-4">
              <div className="space-y-2">
                <label htmlFor="ghost-out" className="text-xs text-muted-foreground uppercase font-bold tracking-wider flex items-center gap-2">
                  <UserMinus className="h-3.5 w-3.5 text-red-400" /> {localText("Spieler raus", "Joueur sortant")}
                </label>
                <select id="ghost-out" disabled={applying || ghostSub.isPending} value={playerOut} onChange={e => { setPlayerOut(e.target.value); resetPreview(); }} className="w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm focus:border-primary outline-none">
                  <option value="">{localText("Spieler wählen …", "Choisir un joueur…")}</option>
                  {assignedPlayers.map(p => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} {p.shirtNumber ? `(#${p.shirtNumber})` : ''}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <label htmlFor="ghost-in" className="text-xs text-muted-foreground uppercase font-bold tracking-wider flex items-center gap-2">
                  <UserPlus className="h-3.5 w-3.5 text-blue-400" /> {localText("Spieler rein", "Joueur entrant")}
                </label>
                <select id="ghost-in" disabled={applying || ghostSub.isPending} value={playerIn} onChange={e => { setPlayerIn(e.target.value); resetPreview(); }} className="w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm focus:border-primary outline-none">
                  <option value="">{localText("Einwechselspieler wählen …", "Choisir un remplaçant…")}</option>
                  {availableSubs.map(p => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} {p.shirtNumber ? `(#${p.shirtNumber})` : ''}</option>)}
                </select>
              </div>
              <Button onClick={handleGhost} disabled={!playerOut || !playerIn || ghostSub.isPending || applying} className="w-full">
                {localText("Auswechslung ansehen", "Aperçu du remplacement")} <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </CardContent>
          </Card>

          {applyError && (
            <div role="alert" className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-300 text-sm">
              {applyError}
            </div>
          )}

          <AnimatePresence>
            {result && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <Card className="bg-card border-border">
                  <CardContent className="p-5">
                    <h3 className="font-display font-bold text-base text-white mb-3">{localText("Geänderte Aufgaben", "Missions modifiées")}</h3>

                    {result.warnings.length > 0 && (
                      <div className="mb-3 space-y-2">
                        {result.warnings.map((w, i) => (
                          <div key={i} className="flex items-start gap-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
                            <AlertTriangle className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                            <p className="text-xs text-amber-300">{w}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {result.updatedRoleMapping.map((mapping: GhostSubstitutionResponseUpdatedRoleMappingItem) => (
                      <div key={mapping.roleId} className="flex items-center justify-between p-2 rounded-lg bg-secondary/30 mb-1.5">
                        <span className="text-sm font-medium text-white">{mapping.roleName}</span>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-red-400">{players?.find(p => p.id === mapping.previousPlayerId)?.lastName || mapping.previousPlayerId}</span>
                          <ArrowRight className="h-3 w-3 text-blue-400" />
                          <span className="text-blue-400">{players?.find(p => p.id === mapping.newPlayerId)?.lastName || mapping.newPlayerId}</span>
                        </div>
                      </div>
                    ))}

                    {result.suitabilityHints.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        {result.suitabilityHints.map((hint: GhostSubstitutionResponseSuitabilityHintsItem, i: number) => (
                          <div key={i} className={`flex items-start gap-2 p-2 rounded-lg text-xs ${hint.severity === 'critical' ? 'bg-red-500/10 text-red-300 border border-red-500/20' : hint.severity === 'warning' ? 'bg-amber-500/10 text-amber-300 border border-amber-500/20' : 'bg-blue-500/10 text-blue-300 border border-blue-500/20'}`}>
                            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                            <span>{hint.roleName}: {hint.hint}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {result.warnings.length === 0 && result.suitabilityHints.length === 0 && (
                      <div className="flex items-center gap-2 text-emerald-400 text-sm mt-2">
                        <CheckCircle2 className="h-4 w-4" /> {localText("Keine Hinweise zu dieser Auswechslung", "Aucune remarque sur ce remplacement")}
                      </div>
                    )}

                    {applied ? (
                      <div role="status" className="flex items-center gap-2 text-emerald-400 text-sm mt-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                        <CheckCircle2 className="h-4 w-4" /> {localText("Auswechslung gespeichert", "Remplacement enregistré")}
                      </div>
                    ) : (
                      <div className="flex gap-3 mt-4 pt-3 border-t border-border">
                        <Button
                          className="flex-1"
                          disabled={applying}
                          onClick={handleApply}
                        >
                          <Check className="h-4 w-4 mr-2" /> {applying ? localText("Wird gespeichert …", "Enregistrement…") : localText("Auswechslung speichern", "Enregistrer le remplacement")}
                        </Button>
                        <Button
                          variant="outline"
                          className="border-border"
                          disabled={applying}
                          onClick={() => { resetPreview(); setPlayerOut(''); setPlayerIn(''); }}
                        >
                          <X className="h-4 w-4 mr-2" /> {localText("Abbrechen", "Annuler")}
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="space-y-4">
          {result && (
            <div>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">{localText("Vorher", "Avant")}</h3>
              <Card className="bg-card border-border overflow-hidden opacity-60">
                <CardContent className="p-0">
                  <Pitch
                    roles={(setPiece?.roles || []).map(r => ({
                      id: r.id,
                      name: r.name,
                      startPosition: r.startPosition,
                      color: result.updatedRoleMapping.some(m => m.roleId === r.id) ? '#ef4444' : undefined,
                    }))}
                    halfPitch={pitchOrientationForCategory(setPiece?.category ?? '') === 'half'}
                  />
                </CardContent>
              </Card>
            </div>
          )}
          <div>
            {result && <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">{localText("Nachher", "Après")}</h3>}
            <Card className={`bg-card border-border overflow-hidden ${result ? 'ring-1 ring-primary/40' : ''}`}>
              <CardContent className="p-0">
                <Pitch
                  roles={afterRoles.length > 0 ? afterRoles : (setPiece?.roles || [])}
                  halfPitch={pitchOrientationForCategory(setPiece?.category ?? '') === 'half'}
                />
              </CardContent>
            </Card>
          </div>
        </div>
      </div>}
    </CoachLayout>
  );
}
