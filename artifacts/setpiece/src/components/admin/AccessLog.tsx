import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { fetchAccessEvents } from '@/lib/platform-admin';
import { tierLabel } from '@/lib/team-plan';

const pageSize = 20;
const dateLabel = (date: string) => new Date(date).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' });

export function AccessLog() {
  const [offset, setOffset] = useState(0);
  const log = useQuery({
    queryKey: ['platform-admin', 'access-events', offset],
    staleTime: 0,
    queryFn: ({ signal }) => fetchAccessEvents(offset, signal),
  });

  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">Wer hat wann einen Gratiszugang vergeben, geändert oder widerrufen? Neueste Einträge zuerst.</p>
    {log.isPending && <p role="status">Protokoll wird geladen …</p>}
    {log.isError && <p role="alert">{log.error.message} <Button variant="link" onClick={() => void log.refetch()}>Erneut laden</Button></p>}
    {log.data?.events.length === 0 && <p>Noch keine Einträge.</p>}
    <ol className="space-y-3">
      {log.data?.events.map(event => <li key={event.id} className="space-y-1 rounded-xl border border-border bg-card p-4 text-sm">
        <p className="font-semibold">{event.action === 'grant' ? 'Gespeichert' : 'Widerrufen'}: {tierLabel(event.tier)} für {event.teamName ?? 'gelöschtes Team'}</p>
        {event.action === 'grant' && <p>{event.expiresAt ? `Gültig bis ${dateLabel(event.expiresAt)}` : 'Unbefristet'}</p>}
        <p className="break-words">Grund: {event.reason}</p>
        <p className="break-all text-muted-foreground">{dateLabel(event.createdAt)} · {event.adminEmail ?? 'gelöschtes Konto'}</p>
      </li>)}
    </ol>
    {(offset > 0 || log.data?.hasMore) && <div className="flex gap-2">
      <Button variant="outline" disabled={offset === 0 || log.isFetching} onClick={() => setOffset(offset - pageSize)}>Zurück</Button>
      <Button variant="outline" disabled={!log.data?.hasMore || log.isFetching} onClick={() => setOffset(offset + pageSize)}>Weiter</Button>
    </div>}
  </div>;
}
