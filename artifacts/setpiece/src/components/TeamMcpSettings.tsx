import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plug } from 'lucide-react';
import { Link } from 'wouter';
import { KiSteps } from '@/components/KiSteps';
import { localText } from '@/lib/frEditor';
import { LANG } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';

type Team = { id: string; name: string };
type Connection = { available: boolean; enabled: boolean; canManage: boolean; endpoint: string | null; clientId: string | null };
const text = (de: string, en: string, fr: string) => ({ de, en, fr })[LANG];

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
      if (!response.ok) throw new Error(text('Die Änderung konnte nicht gespeichert werden.', 'Could not save the change.', 'La modification n’a pas pu être enregistrée.'));
    },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: key }); },
  });
  const selected = data?.find(entry => entry?.team.id === selectedId) ?? data?.[0];
  if (!selected) return null;
  const { team, connection } = selected;

  return <Card className="bg-card border-border mb-6">
    <CardContent className="p-6 space-y-3">
      <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
        <Plug className="h-4 w-4 text-primary" /> {text('KI-Assistenten verbinden (MCP)', 'Connect AI assistants (MCP)', 'Connecter des assistants IA (MCP)')}
      </h2>
      <p className="text-sm text-muted-foreground">{text('Claude, ChatGPT und kompatible Assistenten können Vorlagen suchen und private Entwürfe für das ausgewählte Team anlegen.', 'Claude, ChatGPT and compatible assistants can find templates and create private drafts for the selected team.', 'Claude, ChatGPT et les assistants compatibles peuvent rechercher des modèles et créer des brouillons privés pour l’équipe choisie.')}</p>
      <p id="mcp-team-label" className="text-sm font-medium">Team</p>
      <Select value={team.id} disabled={save.isPending} onValueChange={value => { setSelectedId(value); setCopyStatus(''); save.reset(); }}>
        <SelectTrigger aria-labelledby="mcp-team-label" className="min-h-11 w-full max-w-sm rounded-lg bg-background px-3.5 text-left text-sm"><SelectValue /></SelectTrigger>
        <SelectContent className="rounded-xl">
          {data?.map(entry => entry && <SelectItem key={entry.team.id} value={entry.team.id} className="min-h-10 rounded-md text-sm">{entry.team.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <p className="text-sm text-muted-foreground" role="status">{connection.enabled
        ? (connection.available ? (text('Zugriff aktiv', 'Access active', 'Accès actif')) : (text('Zugriff wegen fehlender Tarifberechtigung gesperrt', 'Access blocked by current plan', 'Accès bloqué par l’offre actuelle')))
        : (text('Zugriff deaktiviert', 'Access disabled', 'Accès désactivé'))}</p>
      {connection.canManage && <>
        {connection.enabled && <p className="text-sm text-muted-foreground">{text('Ein Widerruf trennt alle KI-Verbindungen dieses Teams.', 'Revoking disconnects every AI connection for this team.', 'La révocation coupe toutes les connexions IA de cette équipe.')}</p>}
        <Button variant={connection.enabled ? 'outline' : 'default'} type="button" className="min-h-11" disabled={save.isPending}
          onClick={() => { setCopyStatus(''); save.mutate({ teamId: team.id, enabled: !connection.enabled }); }}>
          {save.isPending ? (text('Speichert …', 'Saving…', 'Enregistrement…')) : connection.enabled
            ? (text('Zugriff für dieses Team widerrufen', 'Revoke access for this team', 'Révoquer l’accès de cette équipe'))
            : (text('Zugriff für dieses Team aktivieren', 'Enable access for this team', 'Activer l’accès pour cette équipe'))}
        </Button>
      </>}
      {save.error && <p className="text-sm text-destructive" role="alert">{save.error.message}</p>}
      {LANG !== 'en' && <details className="rounded-lg border border-border">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">{localText('So verbindest du Claude (Animation)', 'Connecter Claude (animation)')}</summary>
        <div className="space-y-3 border-t border-border p-3">
          <KiSteps guide="connect" />
          <p className="text-sm text-muted-foreground">{localText('Alle Schritte mit Hinweisen:', 'Toutes les étapes en détail :')} <Link href="/ki-verbinden" className="text-primary underline underline-offset-4">{localText('Anleitung ansehen', 'Voir le guide')}</Link></p>
        </div>
      </details>}
      {connection.endpoint && <div className="space-y-2">
        {[
          { id: 'mcp-url', label: text('MCP-Server-Adresse', 'MCP server URL', 'Adresse du serveur MCP'), value: connection.endpoint },
          { id: 'mcp-client-id', label: text('Client-ID für Claude', 'Client ID for Claude', 'Identifiant client pour Claude'), value: connection.clientId },
        ].map(({ id, label, value }) => value && <div key={id} className="space-y-2">
          <label className="block text-sm font-medium" htmlFor={id}>{label}</label>
          <div className="flex flex-wrap gap-2">
            <input id={id} className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
              value={value} readOnly onFocus={event => event.target.select()} />
            <Button type="button" variant="outline" className="min-h-11" aria-label={`${label}: ${text('Kopieren', 'Copy', 'Copier')}`} onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                setCopyStatus(text(`${label} kopiert.`, `${label} copied.`, `${label} : copié.`));
              } catch {
                document.getElementById(id)?.focus();
                setCopyStatus(text('Du kannst den markierten Text manuell kopieren.', 'Copy the selected text manually.', 'Vous pouvez copier le texte sélectionné manuellement.'));
              }
            }}>{text('Kopieren', 'Copy', 'Copier')}</Button>
          </div>
        </div>)}
        <p className="text-sm text-muted-foreground">{text('Füge Adresse und Client-ID in Claude beim Anlegen des Connectors ein. Wähle beim SETPIECE-Login das Team, mit dem der Assistent arbeiten darf.', 'Add the URL and client ID when you create the connector in Claude. During SETPIECE sign-in, choose the team the assistant can access.', 'Saisissez l’adresse et l’identifiant client lors de la création du connecteur dans Claude. À la connexion à SETPIECE, choisissez l’équipe accessible à l’assistant.')}</p>
        {copyStatus && <p className="text-sm" role="status">{copyStatus}</p>}
      </div>}
    </CardContent>
  </Card>;
}
