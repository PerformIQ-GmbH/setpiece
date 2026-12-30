import { localPlan } from '@/lib/frPublic';
import { useState, useEffect } from 'react';
import { CoachLayout } from '@/components/Layout';
import { useListTeams, useUpdateTeam, useGetCurrentAuthUser } from '@workspace/api-client-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Settings as SettingsIcon, Palette, User, CreditCard, Loader2, ExternalLink, Download, Smartphone, CheckCircle2, Languages } from 'lucide-react';
import { LANG, t, getLangSetting, setLangSetting } from '@/lib/i18n';
import { describeError } from '@/lib/apiErrors';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';
import { motion } from 'framer-motion';
import { PilotAccessPanel } from '@/components/PilotAccessPanel';
import { teamPlanLabel, tierLabel } from '@/lib/team-plan';
import { TeamMcpSettings } from '@/components/TeamMcpSettings';

const BASE = import.meta.env.BASE_URL || '/';

export default function Settings() {
  const { data: auth } = useGetCurrentAuthUser();
  const { data: teams, refetch } = useListTeams();
  const updateTeam = useUpdateTeam();
  const team = teams?.[0];
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState(false);
  const { canInstall, isInstalled, triggerInstall, isSafari } = useInstallPrompt();

  const [form, setForm] = useState({
    name: '', clubName: '', coachName: '', logoUrl: '',
    primaryColor: '#10b981', secondaryColor: '#1e293b'
  });
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (team) {
      setForm({
        name: team.name || '', clubName: team.clubName || '', coachName: team.coachName || '',
        logoUrl: team.logoUrl || '',
        primaryColor: team.teamColors?.primary || '#10b981',
        secondaryColor: team.teamColors?.secondary || '#1e293b'
      });
    }
  }, [team]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team) return;
    setSaveError('');
    try {
      await updateTeam.mutateAsync({
        teamId: team.id,
        data: {
          name: form.name, clubName: form.clubName || null, coachName: form.coachName || null,
          logoUrl: form.logoUrl || null,
          teamColors: { primary: form.primaryColor, secondary: form.secondaryColor }
        }
      });
    } catch (err) {
      setSaveError(describeError(err, LANG === 'fr' ? 'Impossible d’enregistrer les modifications. Vérifie ta connexion et réessaie.' : 'Die Änderungen konnten nicht gespeichert werden. Prüfe die Verbindung und versuche es nochmals.'));
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    refetch();
  };

  return (
    <CoachLayout>
      <div className="max-w-2xl mx-auto">
        <div className="mb-8">
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <SettingsIcon className="h-6 w-6 text-primary" /> {t('Settings')}
          </h1>
        </div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="bg-card border-border mb-6">
            <CardContent className="p-6">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-4">
                <Languages className="h-4 w-4 text-primary" /> {t('Language')}
              </h2>
              <p className="text-xs text-muted-foreground mb-3">{t('Choose the app language.')}</p>
              <div className="flex flex-wrap gap-2">
                {([
                  { value: 'auto' as const, label: t('Automatic (browser)') },
                  { value: 'de' as const, label: t('German') },
                  { value: 'fr' as const, label: 'Français' },
                  { value: 'en' as const, label: t('English') },
                ]).map(opt => (
                  <button
                    key={opt.value}
                    onClick={() => setLangSetting(opt.value)}
                    className={`px-4 h-11 rounded-xl text-xs font-semibold border transition-colors ${
                      getLangSetting() === opt.value
                        ? 'bg-primary/20 text-primary border-primary/30'
                        : 'text-muted-foreground border-border hover:text-white hover:bg-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="bg-card border-border mb-6">
            <CardContent className="p-6">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-4">
                <User className="h-4 w-4 text-primary" /> {LANG === 'fr' ? 'Compte' : t('Account')}
              </h2>
              <div className="flex items-center gap-4">
                {auth?.user?.profileImageUrl
                  ? <img src={auth.user.profileImageUrl} alt="" className="w-14 h-14 rounded-full border border-border" />
                  : <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-secondary text-lg font-semibold text-primary">{auth?.user?.firstName?.[0]}{auth?.user?.lastName?.[0]}</span>}
                <div>
                  <p className="font-semibold text-white">{auth?.user?.firstName} {auth?.user?.lastName}</p>
                  <p className="text-sm text-muted-foreground">{auth?.user?.email}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {team && <PilotAccessPanel team={team} onRedeemed={() => { void refetch(); }} />}
        {!!teams?.length && auth?.user?.id && <TeamMcpSettings teams={teams} userId={auth.user.id} />}
        {team && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <Card className="bg-card border-border mb-6">
              <CardContent className="p-6">
                <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-4">
                  <CreditCard className="h-4 w-4 text-primary" /> {LANG === 'fr' ? 'Abonnement' : t('Subscription')}
                </h2>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-muted-foreground">{LANG === 'fr' ? 'Offre actuelle' : t('Current Plan')}</p>
                    <p className="text-lg font-bold text-white">{localPlan(teamPlanLabel(team))}</p>
                    {team.complimentaryAccess?.active && <p className="text-sm text-muted-foreground">
                      {LANG === 'fr' ? 'Accès gratuit' : 'Gratiszugang'} {localPlan(tierLabel(team.complimentaryAccess.tier))} {team.complimentaryAccess.expiresAt
                        ? (LANG === 'fr' ? `jusqu’au ${new Date(team.complimentaryAccess.expiresAt).toLocaleString('fr-CH', { dateStyle: 'medium', timeStyle: 'short' })}` : `bis ${new Date(team.complimentaryAccess.expiresAt).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })}`)
                        : 'unbefristet'}
                    </p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {/* Bei offener Zahlung gilt der Tarif «free», das Abo läuft in Stripe aber weiter. */}
                    {team.stripeCustomerId && (
                      <Button
                        variant="outline"
                        disabled={portalLoading}
                        onClick={async () => {
                          setPortalLoading(true);
                          setPortalError(false);
                          try {
                            const res = await fetch('/api/billing/portal', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              credentials: 'include',
                              body: JSON.stringify({ teamId: team.id }),
                            });
                            const data = await res.json();
                            if (!data.url) throw new Error('No portal URL');
                            window.location.href = data.url;
                          } catch {
                            setPortalError(true);
                          } finally {
                            setPortalLoading(false);
                          }
                        }}
                      >
                        {portalLoading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <ExternalLink className="h-4 w-4 mr-1" />}
                        {LANG === 'fr' ? 'Gérer l’abonnement' : t('Manage Subscription')}
                      </Button>
                    )}
                    {(team.tier === 'free' || !team.stripeCustomerId) && (
                      <Button variant="outline" onClick={() => { window.location.href = `${BASE}pricing`; }}>
                        {LANG === 'fr' ? 'Changer d’offre' : t('Upgrade Plan')}
                      </Button>
                    )}
                  </div>
                </div>
                {portalError && <p role="alert" className="mt-3 text-sm text-red-300">{LANG === 'fr' ? 'Impossible d’ouvrir la gestion de l’abonnement. Réessaie ou contacte-nous.' : 'Die Abo-Verwaltung konnte nicht geöffnet werden. Versuche es erneut oder kontaktiere uns.'}</p>}
              </CardContent>
            </Card>
          </motion.div>
        )}

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
          <Card className="bg-card border-border mb-6">
            <CardContent className="p-6">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-4">
                <Smartphone className="h-4 w-4 text-primary" /> {LANG === 'fr' ? 'Installer l’application' : t('Install App')}
              </h2>
              {isInstalled ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">{LANG === 'fr' ? 'SETPIECE est installé sur cet appareil.' : t('SETPIECE is installed on this device.')}</p>
                  <Button className="w-full" disabled>
                    <CheckCircle2 className="h-4 w-4 mr-2" /> {LANG === 'fr' ? 'Application installée' : t('App Installed')}
                  </Button>
                </div>
              ) : canInstall ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">{LANG === 'fr' ? 'Installe SETPIECE sur ton appareil pour y accéder directement comme à une application.' : t('Install SETPIECE on your device for quick access and an app-like experience.')}</p>
                  <Button className="w-full" onClick={triggerInstall}>
                    <Download className="h-4 w-4 mr-2" /> {LANG === 'fr' ? 'Installer SETPIECE' : t('Install SETPIECE')}
                  </Button>
                </div>
              ) : isSafari ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">{LANG === 'fr' ? 'Pour installer SETPIECE sur ton appareil :' : t('To install SETPIECE on your device:')}</p>
                  <ol className="text-sm text-muted-foreground space-y-1.5 list-decimal list-inside">
                    <li>{LANG === 'fr' ? 'Appuie sur le bouton' : t('Tap the')} <span className="text-white font-medium">{LANG === 'fr' ? 'Partager' : t('Share')}</span> {LANG === 'fr' ? 'dans la barre d’outils de Safari' : t("button in Safari's toolbar")}</li>
                    <li>{LANG === 'fr' ? 'Fais défiler et choisis' : t('Scroll down and tap')} <span className="text-white font-medium">{LANG === 'fr' ? 'Sur l’écran d’accueil' : t('Add to Home Screen')}</span></li>
                    <li>{LANG === 'fr' ? 'Appuie sur' : t('Tap')} <span className="text-white font-medium">{LANG === 'fr' ? 'Ajouter' : t('Add')}</span> {LANG === 'fr' ? 'pour confirmer' : t('to confirm')}</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">{LANG === 'fr' ? 'Pour installer SETPIECE, ouvre ce site dans Chrome ou Edge et cherche l’option d’installation dans le menu du navigateur ou la barre d’adresse.' : t("To install SETPIECE, open this site in Chrome or Edge, then look for the install option in your browser's menu or address bar.")}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {team && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
            <Card className="bg-card border-border">
              <CardContent className="p-6">
                <h2 className="font-display font-bold text-base text-white flex items-center gap-2 mb-4">
                  <Palette className="h-4 w-4 text-primary" /> {LANG === 'fr' ? 'Identité visuelle de l’équipe' : t('Team Branding')}
                </h2>
                <form onSubmit={handleSave} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="team-1" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{LANG === 'fr' ? 'Nom de l’équipe' : t('Team Name')}</label>
                      <input id="team-1" required value={form.name} onChange={e => setForm({...form, name: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="team-2" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{LANG === 'fr' ? 'Nom du club' : t('Club Name')}</label>
                      <input id="team-2" value={form.clubName} onChange={e => setForm({...form, clubName: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="team-3" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{LANG === 'fr' ? 'Nom de l’entraîneur' : t('Coach Name')}</label>
                      <input id="team-3" value={form.coachName} onChange={e => setForm({...form, coachName: e.target.value})} className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="team-4" className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{LANG === 'fr' ? 'URL du logo' : t('Logo URL')}</label>
                      <input id="team-4" value={form.logoUrl} onChange={e => setForm({...form, logoUrl: e.target.value})} placeholder="https://..." className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{LANG === 'fr' ? 'Couleur principale' : t('Primary Color')}</label>
                      <div className="flex gap-2">
                        <input type="color" aria-label={LANG === 'fr' ? 'Couleur principale' : t('Primary Color')} value={form.primaryColor} onChange={e => setForm({...form, primaryColor: e.target.value})} className="w-10 h-10 rounded border border-border cursor-pointer" />
                        <input aria-label={LANG === 'fr' ? 'Couleur principale' : t('Primary Color')} value={form.primaryColor} onChange={e => setForm({...form, primaryColor: e.target.value})} className="min-w-0 flex-1 bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none font-mono" />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground uppercase font-bold tracking-wider">{LANG === 'fr' ? 'Couleur secondaire' : t('Secondary Color')}</label>
                      <div className="flex gap-2">
                        <input type="color" aria-label={LANG === 'fr' ? 'Couleur secondaire' : t('Secondary Color')} value={form.secondaryColor} onChange={e => setForm({...form, secondaryColor: e.target.value})} className="w-10 h-10 rounded border border-border cursor-pointer" />
                        <input aria-label={LANG === 'fr' ? 'Couleur secondaire' : t('Secondary Color')} value={form.secondaryColor} onChange={e => setForm({...form, secondaryColor: e.target.value})} className="min-w-0 flex-1 bg-background border border-border rounded-lg px-3 py-2 text-sm focus:border-primary outline-none font-mono" />
                      </div>
                    </div>
                  </div>
                  {saveError && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{saveError}</p>}
                  <Button type="submit" className="w-full" disabled={updateTeam.isPending}>
                    {saved ? (LANG === 'fr' ? 'Enregistré !' : t('Saved!')) : updateTeam.isPending ? (LANG === 'fr' ? 'Enregistrement…' : t('Saving...')) : (LANG === 'fr' ? 'Enregistrer les modifications' : t('Save Changes'))}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </div>
    </CoachLayout>
  );
}
