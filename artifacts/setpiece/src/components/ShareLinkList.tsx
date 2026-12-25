import { useState } from 'react';
import { useListMatchdays, useListPlayers, useListShareLinks, useRevokeShareLink } from '@workspace/api-client-react';
import type { ShareLink } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/hooks/use-confirm';
import { describeError } from '@/lib/apiErrors';
import { isLinkValid } from '@/lib/matchdayPack';

/** Alle gültigen Spielerlinks des Teams, auch die anderer Spieltage: Jeder zählt zum Planlimit. */
export function ShareLinkList({ teamId, onShow }: { teamId: string; onShow?: (link: ShareLink) => void }) {
  const { data: links, refetch } = useListShareLinks(teamId);
  const { data: matchdays } = useListMatchdays(teamId);
  const { data: players } = useListPlayers(teamId);
  const revokeLink = useRevokeShareLink();
  const confirm = useConfirm();
  const [error, setError] = useState('');

  const active = (links ?? []).filter(link => isLinkValid(link));
  if (active.length === 0) return null;

  const content = ({ matchdayScope }: ShareLink) => {
    if (!matchdayScope) return 'Alle freigegebenen Standards';
    return matchdays ? matchdays.find(matchday => matchday.id === matchdayScope)?.title ?? 'Gelöschter Spieltag' : 'Spieltag';
  };
  const recipients = ({ playerScope }: ShareLink) => {
    if (!playerScope?.length) return 'Ganzes Team';
    const player = playerScope.length === 1 && players?.find(item => item.id === playerScope[0]);
    return player ? `${player.firstName} ${player.lastName}` : `${playerScope.length} Spieler`;
  };

  const revoke = async (link: ShareLink) => {
    setError('');
    const ok = await confirm({
      title: 'Spielerlink widerrufen?',
      description: 'Wer diesen Link oder einen gedruckten QR-Code davon hat, kommt danach nicht mehr hinein. Das lässt sich nicht rückgängig machen.',
      confirmText: 'Widerrufen',
      cancelText: 'Abbrechen',
      destructive: true,
    });
    if (!ok) return;
    try {
      await revokeLink.mutateAsync({ teamId, linkId: link.id });
      await refetch();
    } catch (err) {
      setError((err as { status?: number }).status === 403
        ? 'Spielerlinks widerrufen darf nur der Cheftrainer.'
        : describeError(err, 'Der Link konnte nicht widerrufen werden. Prüfe die Verbindung und versuche es nochmals.'));
    }
  };

  return (
    <section aria-label="Aktive Spielerlinks" className="space-y-2">
      <h2 className="section-label">Aktive Spielerlinks ({active.length})</h2>
      {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      <ul className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.06]">
        {active.map(link => (
          <li key={link.id} className="flex items-center gap-1 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm text-white">{content(link)}</p>
              <p className="text-xs text-muted-foreground">
                {recipients(link)} · vom {new Date(link.createdAt).toLocaleDateString('de-CH')}
                {link.expiresAt && ` · bis ${new Date(link.expiresAt).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })}`}
              </p>
            </div>
            {onShow && <Button type="button" variant="ghost" size="sm" className="min-h-11 px-2" onClick={() => onShow(link)}>Anzeigen</Button>}
            <Button type="button" variant="ghost" size="sm" className="min-h-11 px-2 text-red-300 hover:text-red-200" disabled={revokeLink.isPending} onClick={() => void revoke(link)}>Widerrufen</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
