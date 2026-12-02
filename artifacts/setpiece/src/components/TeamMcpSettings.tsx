import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plug } from 'lucide-react';
import { Link } from 'wouter';
import { KiSteps } from '@/components/KiSteps';
import { LANG } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';

type Team = { id: string; name: string };
type Connection = { available: boolean; enabled: boolean; canManage: boolean; endpoint: string | null };
const de = LANG === 'de';

async function connectionRequest(teamId: string, signal?: AbortSignal, enabled?: boolean) {
  return fetch(`${import.meta.env.BASE_URL}api/teams/${encodeURIComponent(teamId)}/mcp`, {
    cache: 'no-store', signal,
    ...(enabled === undefined ? {} : {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
    }),
  });
}

export function TeamMcpSettings({ teams, userId }: { teams: Team[]; userId: string }) {
  const [selectedId, setSelectedId] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const client = useQueryClient();
  const key = ['team-mcp', userId, teams.map(team => team.id)] as const;
  const { data } = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async ({ signal }) => {
      const entries = await Promise.all(teams.map(async team => {
        const response = await connectionRequest(team.id, signal);
        if (!response.ok) return null;
        return { team, connection: await response.json() as Connection };
      }));
      return entries.filter(entry => entry && (entry.connection.available || (entry.connection.canManage && entry.connection.enabled)));
    },
  });
  const save = useMutation({
    mutationFn: async ({ teamId, enabled }: { teamId: string; enabled: boolean }) => {
      const response = await connectionRequest(teamId, undefined, enabled);
      if (!response.ok) throw new Error(de ? 'Die Änderung konnte nicht gespeichert werden.' : 'Could not save the change.');
    },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: key }); },
  });
  const selected = data?.find(entry => entry?.team.id === selectedId) ?? data?.[0];
  if (!selected) return null;
  const { team, connection } = selected;

  return <Card className="bg-card border-border mb-6">
    <CardContent className="p-6 space-y-3">
      <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
        <Plug className="h-4 w-4 text-primary" /> {de ? 'KI-Assistenten verbinden (MCP)' : 'Connect AI assistants (MCP)'}
      </h2>
      <p className="text-sm text-muted-foreground">{de
        ? 'Claude, ChatGPT und kompatible Assistenten können Vorlagen suchen und private Entwürfe für das ausgewählte Team anlegen.'
        : 'Claude, ChatGPT and compatible assistants can find templates and create private drafts for the selected team.'}</p>
      <p id="mcp-team-label" className="text-sm font-medium">Team</p>
      <Select value={team.id} disabled={save.isPending} onValueChange={value => { setSelectedId(value); setCopyStatus(''); save.reset(); }}>
        <SelectTrigger aria-labelledby="mcp-team-label" className="min-h-11 w-full max-w-sm rounded-lg bg-background px-3.5 text-left text-sm"><SelectValue /></SelectTrigger>
        <SelectContent className="rounded-xl">
          {data?.map(entry => entry && <SelectItem key={entry.team.id} value={entry.team.id} className="min-h-10 rounded-md text-sm">{entry.team.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <p className="text-sm text-muted-foreground" role="status">{connection.enabled
        ? (connection.available ? (de ? 'Zugriff aktiv' : 'Access active') : (de ? 'Zugriff wegen fehlender Tarifberechtigung gesperrt' : 'Access blocked by current plan'))
        : (de ? 'Zugriff deaktiviert' : 'Access disabled')}</p>
      {connection.canManage && <>
        {connection.enabled && <p className="text-sm text-muted-foreground">{de
          ? 'Ein Widerruf trennt alle KI-Verbindungen dieses Teams.' : 'Revoking disconnects every AI connection for this team.'}</p>}
        <Button variant={connection.enabled ? 'outline' : 'default'} type="button" className="min-h-11" disabled={save.isPending}
          onClick={() => { setCopyStatus(''); save.mutate({ teamId: team.id, enabled: !connection.enabled }); }}>
          {save.isPending ? (de ? 'Speichert …' : 'Saving…') : connection.enabled
            ? (de ? 'Zugriff für dieses Team widerrufen' : 'Revoke access for this team')
            : (de ? 'Zugriff für dieses Team aktivieren' : 'Enable access for this team')}
        </Button>
      </>}
      {save.error && <p className="text-sm text-destructive" role="alert">{save.error.message}</p>}
      {de && <details className="rounded-lg border border-border">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">So verbindest du Claude (Animation)</summary>
        <div className="space-y-3 border-t border-border p-3">
          <KiSteps guide="connect" />
          <p className="text-sm text-muted-foreground">Alle Schritte mit Hinweisen: <Link href="/ki-verbinden" className="text-primary underline underline-offset-4">Anleitung ansehen</Link></p>
        </div>
      </details>}
      {connection.endpoint && <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="mcp-url">{de ? 'MCP-Server-Adresse' : 'MCP server URL'}</label>
        <div className="flex flex-wrap gap-2">
          <input id="mcp-url" className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
            value={connection.endpoint} readOnly onFocus={event => event.target.select()} />
          <Button type="button" variant="outline" className="min-h-11" onClick={async () => {
            try {
              await navigator.clipboard.writeText(connection.endpoint!);
              setCopyStatus(de ? 'Adresse kopiert.' : 'URL copied.');
            } catch {
              document.getElementById('mcp-url')?.focus();
              setCopyStatus(de ? 'Du kannst die markierte Adresse manuell kopieren.' : 'Copy the selected URL manually.');
            }
          }}>{de ? 'Kopieren' : 'Copy'}</Button>
        </div>
        <p className="text-sm text-muted-foreground">{de
          ? 'Füge diese Adresse in deinem freigeschalteten Connector ein. Wähle beim SETPIECE-Login das Team, mit dem der Assistent arbeiten darf.'
          : 'Add this URL to your enabled connector. During SETPIECE sign-in, choose the team the assistant can access.'}</p>
        {copyStatus && <p className="text-sm" role="status">{copyStatus}</p>}
      </div>}
    </CardContent>
  </Card>;
}
