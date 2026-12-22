import { useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fetchAdminTeams, type AdminTeam, type TeamFilter } from '@/lib/platform-admin';
import { tierLabel } from '@/lib/team-plan';

const pageSize = 20;
const filters: [TeamFilter, string][] = [
  ['all', 'Alle'], ['inactive', 'Seit 14 Tagen inaktiv'], ['no_set_piece', 'Ohne Standard'],
  ['limit', 'Nahe am Tariflimit'], ['internal', 'Eigene und Test'],
];
const usageLabels: [keyof AdminTeam['usage'], string][] = [
  ['players', 'Spieler'], ['setPieces', 'Standards'], ['matchdays', 'Spieltage'], ['shareLinks', 'Aktive Links'],
];
const dateLabel = (date: string) => new Date(date).toLocaleDateString('de-CH', { dateStyle: 'medium' });

function ago(date: string) {
  const days = Math.floor((Date.now() - new Date(date).getTime()) / 86_400_000);
  if (days < 1) return 'in den letzten 24 Stunden';
  return days === 1 ? 'vor 1 Tag' : `vor ${days} Tagen`;
}

function TeamCard({ team }: { team: AdminTeam }) {
  return <article className="space-y-3 rounded-xl border border-border bg-card p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="break-words text-lg font-semibold sm:text-xl">{team.name}</h2>
        <p className="break-all text-sm text-muted-foreground">
          {team.ownerName ?? 'Trainer ohne Namen'}
          {team.ownerEmail && <> · <a className="underline underline-offset-2 hover:text-foreground" href={`mailto:${team.ownerEmail}`}>{team.ownerEmail}</a></>}
        </p>
      </div>
      <p className="text-sm">{tierLabel(team.effectiveTier)}{team.effectiveTier !== team.billingTier && <span className="text-muted-foreground"> · Abo {tierLabel(team.billingTier)}</span>}</p>
    </div>
    <p className="text-sm">Zuletzt bearbeitet {ago(team.lastActivityAt)}
      {team.inactive && <strong> · inaktiv</strong>}
      <span className="text-muted-foreground"> · erstellt {dateLabel(team.createdAt)}</span>
    </p>
    <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
      {usageLabels.map(([key, label]) => {
        const { used, max } = team.usage[key];
        const state = used >= max ? 'Limit erreicht' : used / max >= 0.8 ? 'fast voll' : null;
        return <div key={key} className={`rounded-lg border p-2 ${state ? 'border-primary' : 'border-border'}`}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="tabular-nums"><strong>{used}</strong> von {max}{state && <span className="block text-xs font-semibold">{state}</span>}</dd>
        </div>;
      })}
    </dl>
  </article>;
}

export function TeamAdmin() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState<{ q: string; filter: TeamFilter; offset: number }>({ q: '', filter: 'all', offset: 0 });
  const teams = useQuery({
    queryKey: ['platform-admin', 'teams', query],
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => fetchAdminTeams(query, signal),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setQuery({ ...query, q: search.trim(), offset: 0 });
  };
  const data = teams.data;

  return <div className="space-y-5">
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="admin-team-search" className="text-sm font-medium">Team, Trainer oder E-Mail</label>
      <div className="flex gap-2">
        <Input id="admin-team-search" type="search" value={search} maxLength={254} onChange={event => setSearch(event.target.value)} />
        <Button type="submit" variant="outline">Suchen</Button>
      </div>
    </form>
    <div role="group" aria-label="Teams filtern" className="flex flex-wrap gap-2">
      {filters.map(([value, label]) => <Button key={value} type="button" size="sm" className="min-h-11 sm:min-h-9"
        variant={value === query.filter ? 'default' : 'outline'} aria-pressed={value === query.filter}
        onClick={() => setQuery({ ...query, filter: value, offset: 0 })}>{label}{data && ` (${data.counts[value]})`}</Button>)}
    </div>
    <p className="text-sm text-muted-foreground">Zuletzt bearbeitete Teams zuerst. Als Aktivität zählen Änderungen an Spielern, Standards und Spieltagen, neue Links und Quizantworten. Blosses Anmelden zählt nicht.</p>
    {teams.isPending && <p role="status">Teams werden geladen …</p>}
    {teams.isError && <p role="alert">{teams.error.message} <Button variant="link" onClick={() => void teams.refetch()}>Erneut laden</Button></p>}
    {data?.total === 0 && <p>Keine Teams gefunden.</p>}
    {data?.teams.map(team => <TeamCard key={team.id} team={team} />)}
    {data && data.total > pageSize && <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" disabled={query.offset === 0 || teams.isFetching} onClick={() => setQuery({ ...query, offset: query.offset - pageSize })}>Zurück</Button>
      <Button variant="outline" disabled={query.offset + pageSize >= data.total || teams.isFetching} onClick={() => setQuery({ ...query, offset: query.offset + pageSize })}>Weiter</Button>
      <span className="text-sm text-muted-foreground">{query.offset + 1}–{Math.min(query.offset + pageSize, data.total)} von {data.total}</span>
    </div>}
  </div>;
}
