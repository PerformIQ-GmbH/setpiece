import { DATE_LOCALE } from '@/lib/i18n';
import { localText } from '@/lib/frEditor';
import { useState } from 'react';
import { CoachLayout } from '@/components/Layout';
import { useRoute } from 'wouter';
import { useGetTeam, useListPlayers, useCreatePlayer, useDeletePlayer, useUpdatePlayer, useListInvites, useCreateInvite, useRevokeInvite, getListPlayersQueryKey } from '@workspace/api-client-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/StatusBadge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { UserPlus, Search, Trash2, Edit2, QrCode, Link2, Copy, Check, RefreshCw, Loader2, HelpCircle, ChevronRight, ClipboardPaste } from 'lucide-react';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { useConfirm } from '@/hooks/use-confirm';
import { useToast } from '@/hooks/use-toast';
import { describeError } from '@/lib/apiErrors';
import { RosterPasteDialog } from '@/components/RosterPasteDialog';
import { TutorialOverlay } from '@/components/editor/TutorialOverlay';
import { ROSTER_TOUR, useGuidedTour } from '@/components/editor/guidedTours';
import { STANDARD_PROFILE_TAG_OPTIONS, SELF_REPORTED_TAG, tagLabel } from '@/lib/roleSuitability';

const FOOT_OPTIONS = ['right', 'left', 'both'];
const FOOT_FR: Record<string, string> = { right: 'Droit', left: 'Gauche', both: 'Les deux' };
const TAG_OPTIONS = [
  ...STANDARD_PROFILE_TAG_OPTIONS.map(o => o.key as string),
  'tall', 'fast', 'captain', 'penalty_taker', 'goalkeeper', 'defender', 'midfielder', 'forward',
];
/** Speichert der Trainer, gelten die Werte als von ihm bestätigt. */
const withoutSelfReport = (tags?: string[] | null) => (tags ?? []).filter(t => t !== SELF_REPORTED_TAG);
type ProfileField = 'height' | 'headingStrength' | 'speed';
const QUICK_FIELDS: Array<{ field: ProfileField; label: string; short: string; unit?: string; min: number; max: number }> = [
  { field: 'height', label: localText("Height (cm)", "Taille (cm)"), short: localText("Grösse", "Taille"), unit: 'cm', min: 100, max: 230 },
  { field: 'headingStrength', label: localText("Heading 1-10", "Jeu de tête de 1 à 10"), short: localText("Kopfball", "Tête"), min: 1, max: 10 },
  { field: 'speed', label: localText("Speed 1-10", "Vitesse de 1 à 10"), short: localText("Tempo", "Vitesse"), min: 1, max: 10 },
];

function PlayerTags({ tags }: { tags?: string[] | null }) {
  return <>{tags?.map(t => (
    <span
      key={t}
      title={t === SELF_REPORTED_TAG ? localText("Vom Spieler beim Beitritt angegeben. Speichern bestätigt die Werte.", "Données saisies par le joueur à son arrivée. Enregistre pour confirmer.") : undefined}
      className={`px-1.5 py-0.5 text-[9px] rounded border font-medium ${t === SELF_REPORTED_TAG ? 'bg-amber-500/10 text-amber-300 border-amber-500/30' : 'bg-primary/10 text-primary border-primary/20'}`}
    >
      {tagLabel(t)}
    </span>
  ))}</>;
}

function getAppBaseUrl() {
  if (typeof window !== 'undefined') {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
    return `${window.location.origin}${base}`;
  }
  return '';
}

export default function Players() {
  const [, params] = useRoute('/teams/:teamId/players');
  const teamId = params?.teamId || '';
  const { data: team } = useGetTeam(teamId);
  const { data: players, refetch } = useListPlayers(teamId, undefined, { query: { queryKey: getListPlayersQueryKey(teamId), refetchInterval: 5000 } });
  const tour = useGuidedTour(ROSTER_TOUR, players !== undefined);
  const createPlayer = useCreatePlayer();
  const updatePlayer = useUpdatePlayer();
  const deletePlayer = useDeletePlayer();
  const confirm = useConfirm();
  const { toast } = useToast();

  const { data: invites, refetch: refetchInvites } = useListInvites(teamId);
  const createInvite = useCreateInvite();
  const revokeInvite = useRevokeInvite();

  const [search, setSearch] = useState('');
  const [filterTag, setFilterTag] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  // Part of the field keys: a failed quick save puts the stored value back.
  const [failedSaves, setFailedSaves] = useState(0);
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [inviteExpiryHours, setInviteExpiryHours] = useState<string>('');
  const [form, setForm] = useState({
    firstName: '', lastName: '', shirtNumber: '', dominantFoot: 'right',
    height: '', status: 'active', tags: [] as string[],
    headingStrength: '', speed: '', notes: ''
  });

  const filtered = players?.filter(p => {
    const matchesSearch = !search || `${p.firstName} ${p.lastName}`.toLowerCase().includes(search.toLowerCase());
    const matchesTag = !filterTag || p.tags?.includes(filterTag);
    return matchesSearch && matchesTag;
    // The API has no fixed order: without this, a player jumps in the list after every save.
  }).sort((a, b) => `${a.createdAt}${a.id}`.localeCompare(`${b.createdAt}${b.id}`)) || [];

  const activeInvite = invites?.find(i => {
    if (i.revokedAt) return false;
    if (i.expiresAt && new Date(i.expiresAt) < new Date()) return false;
    if (i.maxUses && i.useCount >= i.maxUses) return false;
    return true;
  });

  const joinUrl = activeInvite ? `${getAppBaseUrl()}/join/${activeInvite.token}` : '';

  const openEdit = (p: typeof players extends (infer T)[] | undefined ? T : never) => {
    if (!p) return;
    setEditingId(p.id);
    setForm({
      firstName: p.firstName, lastName: p.lastName,
      shirtNumber: p.shirtNumber?.toString() || '', dominantFoot: p.dominantFoot || '',
      height: p.height?.toString() || '', status: p.status || 'active',
      tags: p.tags || [], headingStrength: p.headingStrength?.toString() || '',
      speed: p.speed?.toString() || '', notes: p.notes || ''
    });
    setDialogOpen(true);
  };

  const openNew = () => {
    setEditingId(null);
    setForm({ firstName: '', lastName: '', shirtNumber: '', dominantFoot: 'right', height: '', status: 'active', tags: [], headingStrength: '', speed: '', notes: '' });
    setDialogOpen(true);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tags = withoutSelfReport(form.tags);
    const data = {
      firstName: form.firstName, lastName: form.lastName,
      shirtNumber: form.shirtNumber ? parseInt(form.shirtNumber) : null,
      dominantFoot: form.dominantFoot || null,
      height: form.height ? parseInt(form.height) : null,
      status: form.status, tags: editingId || tags.length > 0 ? tags : undefined,
      headingStrength: form.headingStrength ? parseInt(form.headingStrength) : null,
      speed: form.speed ? parseInt(form.speed) : null,
      notes: form.notes || null,
    };
    setSaveError('');
    try {
      if (editingId) {
        await updatePlayer.mutateAsync({ teamId, playerId: editingId, data });
      } else {
        await createPlayer.mutateAsync({ teamId, data });
      }
    } catch (err) {
      setSaveError(describeError(err, localText("Der Spieler konnte nicht gespeichert werden. Prüfe die Verbindung und versuche es nochmals.", "Impossible d’enregistrer le joueur. Vérifie ta connexion et réessaie."), localText("Entferne einen Spieler, der nicht mehr zum Kader gehört, oder wechsle unter «Preise» auf einen grösseren Plan.", "Retire un joueur qui ne fait plus partie de l’équipe ou change d’offre dans les tarifs.")));
      return;
    }
    setDialogOpen(false);
    refetch();
  };

  type RosterPlayer = NonNullable<typeof players>[number];
  const quickSave = async (p: RosterPlayer, patch: Partial<Record<ProfileField, number | null>> & { dominantFoot?: string }) => {
    try {
      await updatePlayer.mutateAsync({ teamId, playerId: p.id, data: { ...patch, tags: withoutSelfReport(p.tags) } });
    } catch (err) {
      setFailedSaves(n => n + 1);
      toast({ title: `${p.firstName} ${p.lastName} ${localText('wurde nicht gespeichert', 'n’a pas été enregistré')}`, description: describeError(err, localText("Prüfe die Verbindung und versuche es nochmals.", "Vérifie ta connexion et réessaie.")), variant: 'destructive' });
      return;
    }
    refetch();
  };
  const removePlayer = async (p: RosterPlayer) => {
    const ok = await confirm({
      title: localText("Remove player?", "Retirer ce joueur ?"),
      description: `${p.firstName} ${p.lastName} ${localText('will be removed from this team.', 'sera retiré de l’équipe.')}`,
      confirmText: localText("Remove", "Retirer"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await deletePlayer.mutateAsync({ teamId, playerId: p.id });
    } catch (err) {
      toast({ title: `${p.firstName} ${p.lastName} ${localText('wurde nicht gelöscht', 'n’a pas été supprimé')}`, description: describeError(err, localText("Prüfe die Verbindung und versuche es nochmals.", "Vérifie ta connexion et réessaie.")), variant: 'destructive' });
      return;
    }
    setDialogOpen(false);
    refetch();
  };
  const editingPlayer = players?.find(p => p.id === editingId);
  const onQuickBlur = (p: RosterPlayer, field: ProfileField) => (e: React.FocusEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    if (!input.checkValidity()) { input.reportValidity(); return; }
    const value = input.value ? parseInt(input.value) : null;
    if (value !== (p[field] ?? null)) quickSave(p, { [field]: value });
  };

  const toggleTag = (tag: string) => {
    setForm(prev => ({
      ...prev,
      tags: prev.tags.includes(tag) ? prev.tags.filter(t => t !== tag) : [...prev.tags, tag]
    }));
  };

  const buildInviteData = () => {
    const data: { expiresInHours?: number } = {};
    if (inviteExpiryHours) {
      data.expiresInHours = parseInt(inviteExpiryHours);
    }
    return data;
  };

  const handleOpenInvite = () => {
    setInviteDialogOpen(true);
  };

  const changeInvite = async ({ revoke, create }: { revoke?: boolean; create?: boolean }) => {
    try {
      if (revoke && activeInvite) await revokeInvite.mutateAsync({ teamId, inviteId: activeInvite.id });
      if (create) await createInvite.mutateAsync({ teamId, data: buildInviteData() });
      setCopied(false);
    } catch (err) {
      toast({ title: localText('Der Einladungslink wurde nicht geändert', 'Le lien d’invitation n’a pas été modifié'), description: describeError(err, localText("Prüfe die Verbindung und versuche es nochmals.", "Vérifie ta connexion et réessaie.")), variant: 'destructive' });
    }
    // Also after a failure: the old link may already be blocked.
    await refetchInvites();
  };

  const handleCopy = async () => {
    if (joinUrl) {
      try {
        await navigator.clipboard.writeText(joinUrl);
      } catch {
        toast({ title: localText('Kopieren nicht möglich', 'Copie impossible'), description: joinUrl, variant: 'destructive' });
        return;
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <CoachLayout teamId={teamId} teamName={team?.name}>
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">{localText("Squad Roster", "Effectif")}</h1>
          <p className="text-muted-foreground text-sm mt-1">{filtered.length} {localText(filtered.length === 1 ? 'Player' : 'Players', filtered.length === 1 ? 'joueur' : 'joueurs')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={handleOpenInvite} data-tutorial="invite" className="border-primary/30 text-primary hover:bg-primary/10">
            <QrCode className="h-4 w-4 mr-2" /> {localText("Invite Players", "Inviter des joueurs")}
          </Button>
          <Button size="sm" onClick={openNew} data-tutorial="add-player">
            <UserPlus className="h-4 w-4 mr-2" /> {localText("Add Player", "Ajouter un joueur")}
          </Button>
          <Button size="sm" variant="ghost" onClick={tour.start} aria-label={localText("Tour starten", "Lancer la visite")} className="text-muted-foreground hover:text-white">
            <HelpCircle className="h-4 w-4 mr-1.5" /> {localText("Tour", "Visite")}
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            aria-label={localText("Search players...", "Rechercher un joueur…")}
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder={localText("Search players...", "Rechercher un joueur…")}
            className="w-full pl-10 pr-4 py-2 bg-card border border-border rounded-lg text-sm focus:border-primary outline-none"
          />
        </div>
        <select
          aria-label={localText("Nach Merkmal filtern", "Filtrer par étiquette")}
          value={filterTag} onChange={e => setFilterTag(e.target.value)}
          className="bg-card border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none text-muted-foreground w-full sm:w-auto"
        >
          <option value="">{localText("All Tags", "Toutes les étiquettes")}</option>
          {[...TAG_OPTIONS, SELF_REPORTED_TAG].map(t => <option key={t} value={t}>{tagLabel(t)}</option>)}
        </select>
        <Button variant="outline" onClick={() => setPasteOpen(true)} disabled={!players}>
          <ClipboardPaste className="h-4 w-4 mr-2" /> {localText("Liste einfügen", "Coller une liste")}
        </Button>
      </div>
      {pasteOpen && <RosterPasteDialog teamId={teamId} team={team} players={players ?? []} onClose={() => setPasteOpen(false)} onSaved={refetch} />}

      <TutorialOverlay open={tour.open} onClose={tour.close} tour={ROSTER_TOUR} />
      <ul data-tutorial="roster-cards" className="space-y-2.5 md:hidden">
        {filtered.map(p => (
          <li key={p.id}>
            <button type="button" onClick={() => openEdit(p)} className="w-full rounded-xl border border-border bg-card p-3 text-left transition-colors hover:bg-secondary/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              <span className="flex items-center gap-3">
                <span className="w-7 shrink-0 text-center font-mono text-xl font-bold text-primary">{p.shirtNumber || '-'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold text-white">{p.firstName} {p.lastName}</span>
                  <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    {p.dominantFoot
                      ? <span>{localText(p.dominantFoot, FOOT_FR[p.dominantFoot] ?? p.dominantFoot)}</span>
                      : <span className="text-amber-300">{localText("Fuss fehlt", "Pied manquant")}</span>}
                    {QUICK_FIELDS.map(q => p[q.field] == null
                      ? <span key={q.field} className="text-amber-300">{q.short} {localText("fehlt", "à compléter")}</span>
                      : <span key={q.field}>{q.unit ? `${p[q.field]} ${q.unit}` : `${q.short} ${p[q.field]}`}</span>)}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
              </span>
              <span className="mt-2 flex flex-wrap items-center gap-1">
                <StatusBadge status={p.status} />
                <PlayerTags tags={p.tags} />
              </span>
            </button>
          </li>
        ))}
        {filtered.length === 0 && <li className="rounded-xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">{localText("No players found.", "Aucun joueur trouvé.")}</li>}
      </ul>
      <Card data-tutorial="roster-table" className="hidden md:block bg-card border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-secondary/50 text-muted-foreground text-xs uppercase font-bold">
              <tr>
                <th className="px-4 py-3">{localText("No.", "Nº")}</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">{localText("Foot", "Pied")}</th>
                {QUICK_FIELDS.map(q => <th key={q.field} className="px-2 py-3 whitespace-nowrap">{q.label}</th>)}
                <th className="px-4 py-3">{localText("Status", "Statut")}</th>
                <th className="px-4 py-3">{localText("Tags", "Étiquettes")}</th>
                <th className="px-4 py-3 text-right">{localText("Actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((p, idx) => (
                <motion.tr key={p.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: idx * 0.02 }} className="hover:bg-secondary/20 transition-colors">
                  <td className="px-4 py-3 font-mono font-bold text-primary">{p.shirtNumber || '-'}</td>
                  <td className="px-4 py-3 font-semibold text-white">{p.firstName} {p.lastName}</td>
                  <td className="px-4 py-3">
                    <select
                      key={`${p.id}-foot-${p.dominantFoot}-${failedSaves}`}
                      aria-label={`${localText('Foot', 'Pied fort')} ${p.firstName} ${p.lastName}`}
                      defaultValue={p.dominantFoot || ''}
                      onChange={e => e.target.value && quickSave(p, { dominantFoot: e.target.value })}
                      className="bg-background border border-border rounded-md px-1.5 py-1 text-xs focus:border-primary outline-none"
                    >
                      <option value="" disabled>-</option>
                      {FOOT_OPTIONS.map(f => <option key={f} value={f}>{localText(f, FOOT_FR[f])}</option>)}
                    </select>
                  </td>
                  {QUICK_FIELDS.map(q => (
                    <td key={q.field} className="px-2 py-3">
                      <input
                        key={`${p.id}-${q.field}-${p[q.field] ?? ''}-${failedSaves}`}
                        type="number" inputMode="numeric" min={q.min} max={q.max}
                        aria-label={`${q.label} ${p.firstName} ${p.lastName}`}
                        defaultValue={p[q.field] ?? ''}
                        placeholder="-"
                        onBlur={onQuickBlur(p, q.field)}
                        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                        className="w-16 bg-background border border-border rounded-md px-1.5 py-1 text-xs focus:border-primary outline-none"
                      />
                    </td>
                  ))}
                  <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <PlayerTags tags={p.tags} />
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex gap-1 justify-end">
                      <Button variant="ghost" size="icon" aria-label={`${localText('Edit', 'Modifier')} ${p.firstName} ${p.lastName}`} className="h-7 w-7 text-muted-foreground hover:text-white" onClick={() => openEdit(p)}>
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`${localText('Remove', 'Retirer')} ${p.firstName} ${p.lastName}`} className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => removePlayer(p)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </motion.tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">{localText("No players found.", "Aucun joueur trouvé.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={open => { setDialogOpen(open); setSaveError(''); }}>
        <DialogContent className="bg-card border-border sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingId ? localText("Edit Player", "Modifier le joueur") : localText("Add Player", "Ajouter un joueur")}</DialogTitle></DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="player-1" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("First Name", "Prénom")}</label>
                <input id="player-1" required value={form.firstName} onChange={e => setForm({...form, firstName: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
              <div className="space-y-1">
                <label htmlFor="player-2" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Last Name", "Nom")}</label>
                <input id="player-2" required value={form.lastName} onChange={e => setForm({...form, lastName: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="player-3" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Shirt No.", "Nº de maillot")}</label>
                <input id="player-3" type="number" inputMode="numeric" min={1} max={99} value={form.shirtNumber} onChange={e => setForm({...form, shirtNumber: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
              <div className="space-y-1">
                <label htmlFor="player-4" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Foot", "Pied")}</label>
                <select id="player-4" value={form.dominantFoot} onChange={e => setForm({...form, dominantFoot: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none">
                  <option value="">-</option>
                  {FOOT_OPTIONS.map(f => <option key={f} value={f}>{localText(f, FOOT_FR[f])}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="player-5" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Height (cm)", "Taille (cm)")}</label>
                <input id="player-5" type="number" inputMode="numeric" min={100} max={230} value={form.height} onChange={e => setForm({...form, height: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="player-6" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Heading (1-10)", "Jeu de tête (1–10)")}</label>
                <input id="player-6" type="number" min={1} max={10} value={form.headingStrength} onChange={e => setForm({...form, headingStrength: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
              <div className="space-y-1">
                <label htmlFor="player-7" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Speed (1-10)", "Vitesse (1–10)")}</label>
                <input id="player-7" type="number" min={1} max={10} value={form.speed} onChange={e => setForm({...form, speed: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Tags", "Étiquettes")}</label>
              <div className="flex flex-wrap gap-1.5">
                {[...new Set([...TAG_OPTIONS, ...withoutSelfReport(form.tags)])].map(tag => (
                  <button key={tag} type="button" aria-pressed={form.tags.includes(tag)} onClick={() => toggleTag(tag)} className={`px-2 py-1 text-xs rounded-md border transition-all ${form.tags.includes(tag) ? 'bg-primary/20 text-primary border-primary/30' : 'bg-secondary text-muted-foreground border-border hover:border-muted-foreground'}`}>
                    {tagLabel(tag)}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="player-8" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Notes", "Notes")}</label>
              <textarea id="player-8" rows={2} value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none resize-none" />
            </div>
            {saveError && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{saveError}</p>}
            <Button type="submit" className="w-full" disabled={createPlayer.isPending || updatePlayer.isPending}>
              {editingId ? localText("Save Changes", "Enregistrer") : localText("Add Player", "Ajouter un joueur")}
            </Button>
            {editingPlayer && (
              <Button type="button" variant="ghost" className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={deletePlayer.isPending} onClick={() => removePlayer(editingPlayer)}>
                <Trash2 className="h-4 w-4 mr-2" /> {localText("Spieler löschen", "Supprimer le joueur")}
              </Button>
            )}
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={inviteDialogOpen} onOpenChange={setInviteDialogOpen}>
        <DialogContent className="bg-card border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-primary" /> {localText("Spieler einladen", "Inviter des joueurs")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-5 pt-2">
            <p className="text-sm text-muted-foreground">
              {localText("Teile diesen Link oder QR-Code mit deinen Spielern. Sie tragen sich selbst in deinen Kader ein.", "Partage ce lien ou ce code QR pour que les joueurs rejoignent eux-mêmes l’effectif.")}
            </p>

            <div className="space-y-1">
              <label htmlFor="invite-expiry" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{localText("Link gültig", "Validité du lien")}</label>
              <select
                id="invite-expiry"
                value={inviteExpiryHours}
                onChange={e => setInviteExpiryHours(e.target.value)}
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none text-muted-foreground"
              >
                <option value="">{localText("Unbegrenzt", "Illimitée")}</option>
                <option value="24">{localText('24 Stunden', '24 heures')}</option>
                <option value="48">{localText('48 Stunden', '48 heures')}</option>
                <option value="168">{localText('1 Woche', '1 semaine')}</option>
                <option value="720">{localText('30 Tage', '30 jours')}</option>
              </select>
            </div>

            {joinUrl ? (
              <>
                <div className="flex justify-center">
                  <div className="bg-white p-4 rounded-xl">
                    <QRCodeSVG value={joinUrl} size={180} level="M" />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1 bg-background border border-border rounded-lg px-3 py-2 text-xs text-muted-foreground flex items-center gap-2">
                    <Link2 className="w-3.5 h-3.5 shrink-0 text-primary" />
                    <span className="truncate">{joinUrl}</span>
                  </div>
                  <Button size="sm" variant="outline" onClick={handleCopy} aria-label={localText("Link kopieren", "Copier le lien")} className="shrink-0 border-border h-9 w-9 p-0">
                    {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>

                {activeInvite && (
                  <div className="flex items-center justify-between text-xs text-muted-foreground bg-background rounded-lg px-3 py-2 border border-border">
                    <span>{activeInvite.useCount}× {localText('verwendet', 'utilisé')}</span>
                    {activeInvite.expiresAt && (
                      <span>{localText("Läuft ab am", "Expire le")} {new Date(activeInvite.expiresAt).toLocaleDateString(DATE_LOCALE)}</span>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void changeInvite({ revoke: true })}
                    disabled={revokeInvite.isPending}
                    className="flex-1 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    {localText("Sperren", "Désactiver")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void changeInvite({ revoke: true, create: true })}
                    disabled={createInvite.isPending || revokeInvite.isPending}
                    className="flex-1 text-muted-foreground hover:text-white"
                  >
                    {createInvite.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                    {localText("Neuer Link", "Nouveau lien")}
                  </Button>
                </div>
              </>
            ) : (
              <Button
                onClick={() => void changeInvite({ create: true })}
                disabled={createInvite.isPending}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {createInvite.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Link2 className="w-4 h-4 mr-2" />}
                {localText("Einladungslink erstellen", "Créer une invitation")}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </CoachLayout>
  );
}
