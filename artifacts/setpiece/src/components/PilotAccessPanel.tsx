import { localText } from '@/lib/frEditor';
import { DATE_LOCALE } from '@/lib/i18n';
import { useState } from 'react';
import type { Team } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';

export function PilotStatus({ team }: { team: Team }) {
  if (!team.pilotExpiresAt) return null;
  const active = new Date(team.pilotExpiresAt).getTime() > Date.now();
  const date = new Date(team.pilotExpiresAt).toLocaleString(DATE_LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
  return <p className="text-sm leading-relaxed text-muted-foreground">
    {active ? localText(`Solo-Coach-Pilot kostenlos bis ${date}.`, `Essai Solo Coach gratuit jusqu’au ${date}.`) : localText(`Dein kostenloser Pilot endete am ${date}.`, `Ton essai gratuit s’est terminé le ${date}.`)}
    {' '}{localText('Der Pilot endet automatisch. Es wird kein kostenpflichtiges Abo abgeschlossen.', 'L’essai se termine automatiquement. Aucun abonnement payant n’est souscrit.')}
  </p>;
}

export function PilotAccessPanel({ team, onRedeemed }: { team: Team; onRedeemed: () => void }) {
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  if (!team.pilotAvailable) return null;
  if (team.pilotExpiresAt) return <div className="mb-6 rounded-xl border border-primary/30 bg-primary/5 p-5"><PilotStatus team={team} /></div>;
  if (team.tier !== 'free') return null;
  async function redeem(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/teams/${encodeURIComponent(team.id)}/pilot`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      });
      if (!response.ok) throw new Error(response.status === 403
        ? localText('Nur der Besitzer eines kostenlosen Teams kann den Pilot aktivieren.', 'Seul le propriétaire d’une équipe gratuite peut activer l’essai.')
        : response.status === 409 ? localText('Der Code ist nicht verfügbar oder für dein Konto/Team wurde bereits ein Pilot eingelöst.', 'Ce code n’est pas disponible ou un essai a déjà été utilisé pour ton compte ou ton équipe.')
        : localText('Der Pilot konnte nicht aktiviert werden. Prüfe den Code und versuche es erneut.', 'Impossible d’activer l’essai. Vérifie le code et réessaie.'));
      setCode('');
      onRedeemed();
    } catch (failure) { setError(failure instanceof Error ? failure.message : localText('Verbindung fehlgeschlagen. Bitte versuche es erneut.', 'Échec de la connexion. Réessaie.')); }
    finally { setPending(false); }
  }
  return <section className="mb-6 rounded-xl border border-border bg-card p-5" aria-labelledby="pilot-title">
    <h2 id="pilot-title" className="font-display text-lg font-semibold">{localText('Einladung zum 30-Tage-Pilot', 'Invitation à l’essai de 30 jours')}</h2>
    <p className="mb-4 mt-2 text-sm leading-relaxed text-muted-foreground">{localText('Mit persönlichem Einladungscode testest du Solo Coach für dieses Team 30 Tage kostenlos. Keine Zahlungsangaben, kein automatisches Abo. Anschliessend gelten wieder die Grenzen deines kostenlosen Tarifs; deine Daten werden dabei nicht gelöscht.', 'Avec un code d’invitation personnel, tu testes Solo Coach gratuitement pendant 30 jours pour cette équipe. Aucune donnée de paiement, aucun abonnement automatique. Ensuite, les limites de l’offre gratuite s’appliquent de nouveau ; tes données ne sont pas supprimées.')}</p>
    <form onSubmit={redeem} className="space-y-3">
      <label className="block text-sm font-medium" htmlFor="pilot-code">{localText('Dein Einladungscode', 'Ton code d’invitation')}</label>
      <input id="pilot-code" value={code} onChange={event => setCode(event.target.value)} maxLength={32} autoComplete="off" autoCapitalize="characters" spellCheck={false} required className="w-full rounded-lg border border-border bg-background px-3 py-3 font-mono text-sm" />
      {error && <p role="alert" className="text-sm">{error}</p>}
      <Button type="submit" disabled={pending || !/^[a-fA-F0-9]{32}$/.test(code.trim())}>{pending ? localText('Wird aktiviert …', 'Activation…') : localText('30 Tage kostenlos aktivieren', 'Activer 30 jours gratuits')}</Button>
    </form>
  </section>;
}
