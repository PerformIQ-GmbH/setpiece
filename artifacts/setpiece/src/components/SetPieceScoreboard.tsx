// Which set piece works against which opponent: the coach picks the match, logs
// each execution with one tap and filters the record by opponent.
import { useState } from 'react';
import { Link } from 'wouter';
import { getGetMatchdayQueryKey, useGetMatchday, useListMatchdays, useListSetPieces } from '@workspace/api-client-react';
import type { Matchday } from '@workspace/api-client-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PlaybookSelect } from '@/components/PlaybookSelect';
import { OutcomeButtons, RecordTable } from '@/components/OutcomeLog';
import { useRecordOutcome } from '@/hooks/useRecordOutcome';
import { listOpponents, matchOfToday, matchRecord, NO_MATCH } from '@/lib/outcomes';
import { ArrowRight, Trophy } from 'lucide-react';
import { t } from '@/lib/i18n';
import { localText } from '@/lib/frEditor';

const matchLabel = (m: Matchday) =>
  [m.title, m.opponent && `${localText('gegen', 'contre')} ${m.opponent}`, m.date && new Date(m.date).toLocaleDateString('de-CH')].filter(Boolean).join(' · ');

export function SetPieceScoreboard({ teamId }: { teamId: string }) {
  const { data: setPieces } = useListSetPieces(teamId);
  const { data: matchdays } = useListMatchdays(teamId);
  const log = useRecordOutcome(teamId);
  const [picked, setPicked] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');

  const matches = [...(matchdays ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const match = matches.find(m => m.id === picked) ?? (picked === null ? matchOfToday(matches) : undefined);
  const { data: detail } = useGetMatchday(teamId, match?.id ?? '', {
    query: { queryKey: getGetMatchdayQueryKey(teamId, match?.id ?? ''), enabled: !!match },
  });

  const all = setPieces ?? [];
  const inPack = new Set(detail?.setPieces?.map(sp => sp.id));
  // The match pack comes first and in full, then other set pieces up to six rows.
  const pieces = all.filter(sp => sp.status !== 'archived').sort((a, b) => Number(inPack.has(b.id)) - Number(inPack.has(a.id)));
  const loggable = pieces.slice(0, Math.max(6, pieces.filter(sp => inPack.has(sp.id)).length));

  const opponents = listOpponents(all, matches);
  // An undone entry can remove the filtered opponent.
  const opponent = opponents.some(o => o.key === filter) ? filter : 'all';
  const record = matchRecord(all, matches, opponent === 'all' ? {} : { opponent });
  if (pieces.length === 0 && record.length === 0) return null;

  return (
    <Card className="bg-card border-border mb-8">
      <CardContent className="p-4 sm:p-6">
        <h2 className="mb-4 font-display font-bold text-lg text-white flex items-center gap-2">
          <Trophy className="h-5 w-5 text-primary" /> {t('Set-Piece Scoreboard')}
        </h2>
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="min-w-0 space-y-4">
            {matches.length > 0 ? (
              <PlaybookSelect label={localText('Ergebnis eintragen für', 'Enregistrer un résultat pour')} value={match?.id ?? 'none'} onChange={setPicked}
                options={[{ value: 'none', label: localText('Spiel wählen', 'Choisir un match') }, ...matches.map(m => ({ value: m.id, label: matchLabel(m) }))]} />
            ) : matchdays && (
              <div className="text-sm text-muted-foreground">
                <p>{localText('Lege zuerst einen Spieltag an. Danach trägst du hier Tore und Chancen mit einem Tippen ein.', 'Crée d’abord un match. Tu pourras ensuite enregistrer ici les buts et les occasions en un geste.')}</p>
                <Link href={`/teams/${teamId}/matchdays`}>
                  <Button variant="ghost" size="sm" className="mt-2 px-0 text-primary">{localText('Zu den Spieltagen', 'Voir les matchs')} <ArrowRight className="h-3 w-3 ml-1" /></Button>
                </Link>
              </div>
            )}
            {match && loggable.map(sp => (
              <div key={sp.id} className="rounded-xl border border-white/[0.04] bg-secondary/20 p-2.5">
                <Link href={`/teams/${teamId}/set-pieces/${sp.id}/editor`} className="mb-2 block break-words text-sm font-semibold text-white hover:text-primary transition-colors">{sp.title}</Link>
                <OutcomeButtons piece={sp} match={match} log={log} />
              </div>
            ))}
          </div>
          <div className="min-w-0 space-y-4">
            {record.length > 0 ? (
              <>
                <PlaybookSelect label={localText('Bilanz gegen', 'Bilan contre')} value={opponent} onChange={setFilter} options={[
                  { value: 'all', label: localText('Alle Gegner', 'Tous les adversaires') },
                  ...opponents.map(o => ({ value: o.key, label: o.name || (o.key === NO_MATCH ? localText('Ohne Spiel (ältere Einträge)', 'Sans match (anciennes entrées)') : localText('Gegner offen', 'Adversaire à définir')) })),
                ]} />
                <RecordTable groups={record} />
              </>
            ) : <p className="text-sm text-muted-foreground">{t('No results yet')}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
