import { useState } from 'react';
import { CoachLayout } from '@/components/Layout';
import { useRoute } from 'wouter';
import { useGetTeam, useListPlayers, useCreatePlayer, useDeletePlayer, useUpdatePlayer, useListInvites, useCreateInvite, useRevokeInvite, getListPlayersQueryKey } from '@workspace/api-client-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/StatusBadge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { UserPlus, Search, Trash2, Edit2, QrCode, Link2, Copy, Check, RefreshCw, Loader2, HelpCircle } from 'lucide-react';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { useConfirm } from '@/hooks/use-confirm';
import { useToast } from '@/hooks/use-toast';
import { describeError } from '@/lib/apiErrors';
import { TutorialOverlay } from '@/components/editor/TutorialOverlay';
import { ROSTER_TOUR, useGuidedTour } from '@/components/editor/guidedTours';
import { STANDARD_PROFILE_TAG_OPTIONS, SELF_REPORTED_TAG, tagLabel } from '@/lib/roleSuitability';

const FOOT_OPTIONS = ['right', 'left', 'both'];
const TAG_OPTIONS = [
  ...STANDARD_PROFILE_TAG_OPTIONS.map(o => o.key as string),
  'tall', 'fast', 'captain', 'penalty_taker', 'goalkeeper', 'defender', 'midfielder', 'forward',
];
/** Speichert der Trainer, gelten die Werte als von ihm bestätigt. */
const withoutSelfReport = (tags?: string[] | null) => (tags ?? []).filter(t => t !== SELF_REPORTED_TAG);
type ProfileField = 'height' | 'headingStrength' | 'speed';
const QUICK_FIELDS: Array<{ field: ProfileField; label: string; min: number; max: number }> = [
  { field: 'height', label: 'Height (cm)', min: 100, max: 230 },
  { field: 'headingStrength', label: 'Heading 1-10', min: 1, max: 10 },
  { field: 'speed', label: 'Speed 1-10', min: 1, max: 10 },
];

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
  }) || [];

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
      setSaveError(describeError(err, 'Der Spieler konnte nicht gespeichert werden. Prüfe die Verbindung und versuche es nochmals.', 'Entferne einen Spieler, der nicht mehr zum Kader gehört, oder wechsle unter «Preise» auf einen grösseren Plan.'));
      return;
    }
    setDialogOpen(false);
    refetch();
  };

  type RosterPlayer = NonNullable<typeof players>[number];
  const quickSave = async (p: RosterPlayer, patch: Partial<Record<ProfileField, number | null>> & { dominantFoot?: string }) => {
    await updatePlayer.mutateAsync({ teamId, playerId: p.id, data: { ...patch, tags: withoutSelfReport(p.tags) } });
    refetch();
  };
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

  const handleCreateFirstInvite = async () => {
    await createInvite.mutateAsync({ teamId, data: buildInviteData() });
    await refetchInvites();
  };

  const handleRegenerateInvite = async () => {
    if (activeInvite) {
      await revokeInvite.mutateAsync({ teamId, inviteId: activeInvite.id });
    }
    await createInvite.mutateAsync({ teamId, data: buildInviteData() });
    await refetchInvites();
    setCopied(false);
  };

  const handleRevokeInvite = async () => {
    if (activeInvite) {
      await revokeInvite.mutateAsync({ teamId, inviteId: activeInvite.id });
      await refetchInvites();
      setCopied(false);
    }
  };

  const handleCopy = async () => {
    if (joinUrl) {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <CoachLayout teamId={teamId} teamName={team?.name}>
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">Squad Roster</h1>
          <p className="text-muted-foreground text-sm mt-1">{filtered.length} player{filtered.length !== 1 ? 's' : ''}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={handleOpenInvite} data-tutorial="invite" className="border-primary/30 text-primary hover:bg-primary/10">
            <QrCode className="h-4 w-4 mr-2" /> Invite Players
          </Button>
          <Button size="sm" onClick={openNew} data-tutorial="add-player">
            <UserPlus className="h-4 w-4 mr-2" /> Add Player
          </Button>
          <Button size="sm" variant="ghost" onClick={tour.start} aria-label="Tour starten" className="text-muted-foreground hover:text-white">
            <HelpCircle className="h-4 w-4 mr-1.5" /> Tour
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search players..."
            className="w-full pl-10 pr-4 py-2 bg-card border border-border rounded-lg text-sm focus:border-primary outline-none"
          />
        </div>
        <select
          value={filterTag} onChange={e => setFilterTag(e.target.value)}
          className="bg-card border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none text-muted-foreground w-full sm:w-auto"
        >
          <option value="">All Tags</option>
          {[...TAG_OPTIONS, SELF_REPORTED_TAG].map(t => <option key={t} value={t}>{tagLabel(t)}</option>)}
        </select>
      </div>

      <TutorialOverlay open={tour.open} onClose={tour.close} tour={ROSTER_TOUR} />
      <Card data-tutorial="roster-table" className="bg-card border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-secondary/50 text-muted-foreground text-xs uppercase font-bold">
              <tr>
                <th className="px-4 py-3">No.</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Foot</th>
                {QUICK_FIELDS.map(q => <th key={q.field} className="px-2 py-3 whitespace-nowrap">{q.label}</th>)}
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Tags</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((p, idx) => (
                <motion.tr key={p.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: idx * 0.02 }} className="hover:bg-secondary/20 transition-colors">
                  <td className="px-4 py-3 font-mono font-bold text-primary">{p.shirtNumber || '-'}</td>
                  <td className="px-4 py-3 font-semibold text-white">{p.firstName} {p.lastName}</td>
                  <td className="px-4 py-3">
                    <select
                      key={`${p.id}-foot-${p.dominantFoot}`}
                      aria-label={`Foot ${p.firstName} ${p.lastName}`}
                      defaultValue={p.dominantFoot || ''}
                      onChange={e => e.target.value && quickSave(p, { dominantFoot: e.target.value })}
                      className="bg-background border border-border rounded-md px-1.5 py-1 text-xs focus:border-primary outline-none"
                    >
                      <option value="" disabled>-</option>
                      {FOOT_OPTIONS.map(f => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </td>
                  {QUICK_FIELDS.map(q => (
                    <td key={q.field} className="px-2 py-3">
                      <input
                        key={`${p.id}-${q.field}-${p[q.field] ?? ''}`}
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
                      {p.tags?.map(t => (
                        <span
                          key={t}
                          title={t === SELF_REPORTED_TAG ? 'Vom Spieler beim Beitritt angegeben. Speichern bestätigt die Werte.' : undefined}
                          className={`px-1.5 py-0.5 text-[9px] rounded border font-medium ${t === SELF_REPORTED_TAG ? 'bg-amber-500/10 text-amber-300 border-amber-500/30' : 'bg-primary/10 text-primary border-primary/20'}`}
                        >
                          {tagLabel(t)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex gap-1 justify-end">
                      <Button variant="ghost" size="icon" aria-label={`Edit ${p.firstName} ${p.lastName}`} className="h-7 w-7 text-muted-foreground hover:text-white" onClick={() => openEdit(p)}>
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Remove ${p.firstName} ${p.lastName}`} className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={async () => {
                        const ok = await confirm({
                          title: 'Remove player?',
                          description: `${p.firstName} ${p.lastName} will be removed from this team.`,
                          confirmText: 'Remove',
                          destructive: true,
                        });
                        if (!ok) return;
                        try {
                          await deletePlayer.mutateAsync({ teamId, playerId: p.id });
                          refetch();
                        } catch (err) {
                          toast({ title: `${p.firstName} ${p.lastName} wurde nicht gelöscht`, description: describeError(err, 'Prüfe die Verbindung und versuche es nochmals.'), variant: 'destructive' });
                        }
                      }}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </motion.tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">No players found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={open => { setDialogOpen(open); setSaveError(''); }}>
        <DialogContent className="bg-card border-border sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingId ? 'Edit Player' : 'Add Player'}</DialogTitle></DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">First Name</label>
                <input required value={form.firstName} onChange={e => setForm({...form, firstName: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Last Name</label>
                <input required value={form.lastName} onChange={e => setForm({...form, lastName: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Shirt No.</label>
                <input type="number" value={form.shirtNumber} onChange={e => setForm({...form, shirtNumber: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Foot</label>
                <select value={form.dominantFoot} onChange={e => setForm({...form, dominantFoot: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none">
                  <option value="">-</option>
                  {FOOT_OPTIONS.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Height (cm)</label>
                <input type="number" value={form.height} onChange={e => setForm({...form, height: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Heading (1-10)</label>
                <input type="number" min={1} max={10} value={form.headingStrength} onChange={e => setForm({...form, headingStrength: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Speed (1-10)</label>
                <input type="number" min={1} max={10} value={form.speed} onChange={e => setForm({...form, speed: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Tags</label>
              <div className="flex flex-wrap gap-1.5">
                {[...new Set([...TAG_OPTIONS, ...withoutSelfReport(form.tags)])].map(tag => (
                  <button key={tag} type="button" aria-pressed={form.tags.includes(tag)} onClick={() => toggleTag(tag)} className={`px-2 py-1 text-xs rounded-md border transition-all ${form.tags.includes(tag) ? 'bg-primary/20 text-primary border-primary/30' : 'bg-secondary text-muted-foreground border-border hover:border-muted-foreground'}`}>
                    {tagLabel(tag)}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Notes</label>
              <textarea rows={2} value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none resize-none" />
            </div>
            {saveError && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{saveError}</p>}
            <Button type="submit" className="w-full" disabled={createPlayer.isPending || updatePlayer.isPending}>
              {editingId ? 'Save Changes' : 'Add Player'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={inviteDialogOpen} onOpenChange={setInviteDialogOpen}>
        <DialogContent className="bg-card border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-primary" /> Spieler einladen
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-5 pt-2">
            <p className="text-sm text-muted-foreground">
              Teile diesen Link oder QR-Code mit deinen Spielern. Sie tragen sich selbst in deinen Kader ein.
            </p>

            <div className="space-y-1">
              <label htmlFor="invite-expiry" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">Link gültig</label>
              <select
                id="invite-expiry"
                value={inviteExpiryHours}
                onChange={e => setInviteExpiryHours(e.target.value)}
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none text-muted-foreground"
              >
                <option value="">Unbegrenzt</option>
                <option value="24">24 Stunden</option>
                <option value="48">48 Stunden</option>
                <option value="168">1 Woche</option>
                <option value="720">30 Tage</option>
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
                  <Button size="sm" variant="outline" onClick={handleCopy} aria-label="Link kopieren" className="shrink-0 border-border h-9 w-9 p-0">
                    {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>

                {activeInvite && (
                  <div className="flex items-center justify-between text-xs text-muted-foreground bg-background rounded-lg px-3 py-2 border border-border">
                    <span>{activeInvite.useCount}× verwendet</span>
                    {activeInvite.expiresAt && (
                      <span>Läuft ab am {new Date(activeInvite.expiresAt).toLocaleDateString('de-CH')}</span>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleRevokeInvite}
                    disabled={revokeInvite.isPending}
                    className="flex-1 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    Sperren
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleRegenerateInvite}
                    disabled={createInvite.isPending || revokeInvite.isPending}
                    className="flex-1 text-muted-foreground hover:text-white"
                  >
                    {createInvite.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                    Neuer Link
                  </Button>
                </div>
              </>
            ) : (
              <Button
                onClick={handleCreateFirstInvite}
                disabled={createInvite.isPending}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {createInvite.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Link2 className="w-4 h-4 mr-2" />}
                Einladungslink erstellen
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </CoachLayout>
  );
}
