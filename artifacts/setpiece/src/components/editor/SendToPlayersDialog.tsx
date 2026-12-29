import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getListInvitesQueryKey, getListShareLinksQueryKey } from '@workspace/api-client-react';
import { AlertCircle, Check, Copy, Loader2, Send, Share2, UserPlus } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Link } from 'wouter';
import { InviteCard } from '@/components/InviteCard';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { planLimitOf } from '@/lib/apiErrors';
import { copyText } from '@/lib/copyText';
import { LANG } from '@/lib/i18n';
import { localText } from '@/lib/frEditor';
import { describeShareError } from '@/lib/matchdayPack';
import { ensureInviteUrl, ensureTeamLinkUrl } from '@/lib/teamLinks';

export type PublishResult = 'published' | 'unsaved' | 'forbidden' | 'failed';

interface Props {
  teamId: string;
  teamName: string;
  /** `undefined`: lädt noch. `null`: nicht abrufbar, dann sperrt der Kader das Senden nicht. */
  playerCount: number | null | undefined;
  onRefreshPlayers: () => void;
  openRoles: number;
  onAssignRoles: () => void;
  onPublish: () => Promise<PublishResult>;
}

const publishErrors: Record<Exclude<PublishResult, 'published'>, string> = {
  unsaved: localText('Deine Zeichnung ist noch nicht gespeichert, darum wurde nichts gesendet. Prüfe die Verbindung und versuche es nochmals.', "Ton dessin n’est pas encore enregistré, rien n’a donc été envoyé. Vérifie ta connexion et réessaie."),
  forbidden: localText('Veröffentlichen darf nur der Cheftrainer. Deine Zeichnung ist gespeichert, er kann sie von hier aus senden.', "Seul l’entraîneur principal peut publier. Ton dessin est enregistré, il peut l’envoyer d’ici."),
  failed: localText('Der Standard konnte nicht veröffentlicht werden. Prüfe die Verbindung und versuche es nochmals.', "Impossible de publier la combinaison. Vérifie ta connexion et réessaie."),
};

export function linkErrorText(err: unknown): string {
  if (LANG !== 'fr') return describeShareError(err, false);
  const limit = planLimitOf(err);
  if (limit) return `Ton offre permet ${limit.limit ?? 'un nombre limité de'} liens joueurs. Révoque un lien dans « Matchs » ou change d’offre dans « Tarifs ».`;
  if ((err as { status?: number } | null)?.status === 403) return "Seul l’entraîneur principal peut créer des liens joueurs.";
  return "Impossible de créer le lien pour les joueurs. Vérifie ta connexion et réessaie.";
}

export function SendToPlayersDialog({ open, onOpenChange, ...props }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={next => { if (next || !busy) onOpenChange(next); }}>
      <DialogContent closeLabel={localText('Schliessen', "Fermer")} className="max-h-[calc(100dvh-1.5rem)] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl p-5 sm:max-w-md">
        <SendFlow {...props} busy={busy} setBusy={setBusy} />
      </DialogContent>
    </Dialog>
  );
}

export function Failure({ children }: { children: string }) {
  return (
    <p role="alert" className="flex gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {children}
    </p>
  );
}

function SendFlow({ teamId, teamName, playerCount, onRefreshPlayers, openRoles, onAssignRoles, onPublish, busy, setBusy }: Props & { busy: boolean; setBusy: (busy: boolean) => void }) {
  const queryClient = useQueryClient();
  // Kommt der erste Spieler dazu, während die Einladung offen ist, bleibt sie stehen, bis der Trainer weitergeht.
  const [inviting, setInviting] = useState(playerCount === 0);
  const [published, setPublished] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const running = useRef(false);

  useEffect(() => { if (playerCount === 0) setInviting(true); }, [playerCount]);

  const send = async () => {
    // Ein Doppeltipp kommt an, bevor der Knopf gesperrt ist.
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      if (!published) {
        const result = await onPublish();
        if (result !== 'published') { setError(publishErrors[result]); return; }
        setPublished(true);
      }
      try {
        setUrl(await ensureTeamLinkUrl(teamId));
        void queryClient.invalidateQueries({ queryKey: getListShareLinksQueryKey(teamId) });
      } catch (err) {
        setError(linkErrorText(err));
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  if (url) return <LinkReady url={url} teamName={teamName} />;
  if (inviting) return <InviteFirst teamId={teamId} teamName={teamName} joined={playerCount ?? 0} onRefreshPlayers={onRefreshPlayers} onContinue={() => setInviting(false)} />;

  return (
    <>
      <DialogHeader className="pr-8 text-left">
        <DialogTitle>{published ? localText('Veröffentlicht, aber noch ohne Link', "Publié, mais sans lien") : localText('An Spieler senden', "Envoyer aux joueurs")}</DialogTitle>
        <DialogDescription>
          {published
            ? localText('Wer den Teamlink schon hat, sieht den Standard bereits.', "Les joueurs qui ont déjà le lien de l’équipe voient la combinaison.")
            : localText('Der Standard wird für alle mit dem Teamlink sichtbar. Danach bekommst du den Link für den Teamchat.', "La combinaison devient visible pour tous ceux qui ont le lien de l’équipe. Tu reçois ensuite le lien à partager.")}
        </DialogDescription>
      </DialogHeader>

      {!published && openRoles > 0 && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-sm text-amber-100">
          <p className="font-semibold">{openRoles === 1 ? localText('1 Rolle offen', "1 rôle à attribuer") : localText(`${openRoles} Rollen offen`, `${openRoles} rôles à attribuer`)}</p>
          <p className="mt-1">{localText('Wer keine Rolle hat, findet unter dem Link keine Aufgabe zu diesem Standard.', "Un joueur sans rôle ne trouvera pas de mission pour cette combinaison.")}</p>
        </div>
      )}

      {error && <Failure>{error}</Failure>}

      <div className="grid gap-2">
        {!published && openRoles > 0 && (
          <Button type="button" className="min-h-12" onClick={onAssignRoles} disabled={busy}>
            <UserPlus className="mr-2 size-4" aria-hidden="true" /> {localText('Rollen zuteilen', "Attribuer les rôles")}
          </Button>
        )}
        <Button type="button" className="min-h-12" variant={!published && openRoles > 0 ? 'outline' : 'default'} onClick={() => void send()} disabled={busy || playerCount === undefined}>
          {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 size-4" aria-hidden="true" />}
          {busy ? localText('Einen Moment …', "Un instant…")
            : published ? localText('Link nochmals holen', "Réessayer d’obtenir le lien")
            : openRoles > 0 ? localText('Trotzdem senden', "Envoyer quand même")
            : localText('Veröffentlichen und Link holen', "Publier et obtenir le lien")}
        </Button>
      </div>
    </>
  );
}

function InviteFirst({ teamId, teamName, joined, onRefreshPlayers, onContinue }: { teamId: string; teamName: string; joined: number; onRefreshPlayers: () => void; onContinue: () => void }) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  const load = async () => {
    setFailed(false);
    try {
      setUrl(await ensureInviteUrl(teamId));
      void queryClient.invalidateQueries({ queryKey: getListInvitesQueryKey(teamId) });
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useRef(onRefreshPlayers);
  refresh.current = onRefreshPlayers;
  useEffect(() => {
    const timer = setInterval(() => refresh.current(), 5000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <DialogHeader className="pr-8 text-left">
        <DialogTitle>{localText('Zuerst Spieler einladen', "Invite d’abord tes joueurs")}</DialogTitle>
        <DialogDescription>
          {localText('Dein Kader ist noch leer. Sobald Spieler dabei sind, verteilst du die Rollen und sendest den Standard. Veröffentlicht ist noch nichts.', "Ton effectif est vide. Dès que des joueurs l’ont rejoint, attribue les rôles et envoie la combinaison. Rien n’est encore publié.")}
        </DialogDescription>
      </DialogHeader>
      <InviteCard url={url} loading={!url && !failed} failed={failed} teamName={teamName} onRetry={() => void load()} />
      <div role="status">
        {joined > 0 && (
          <Button type="button" className="min-h-12 w-full" onClick={onContinue}>
            <Check className="mr-2 size-4" aria-hidden="true" /> {joined === 1 ? localText('1 Spieler ist dabei, weiter', "1 joueur inscrit, continuer") : localText(`${joined} Spieler sind dabei, weiter`, `${joined} joueurs inscrits, continuer`)}
          </Button>
        )}
      </div>
      <Button asChild variant="ghost" className="min-h-11">
        <Link href={`/teams/${teamId}/players`}>{localText('Spieler selbst erfassen', "Ajouter les joueurs moi-même")}</Link>
      </Button>
    </>
  );
}

function LinkReady({ url, teamName }: { url: string; teamName: string }) {
  const [copyState, setCopyState] = useState<'' | 'copied' | 'failed'>('');
  const title = useRef<HTMLHeadingElement>(null);
  // Der Knopf davor ist weg, sonst fiele der Fokus aus dem Fenster.
  useEffect(() => { title.current?.focus(); }, []);
  const message = localText(`Neuer Standard für ${teamName || 'unser Team'}: Öffne den Link, wähle deinen Namen und schau dir deine Aufgabe an.`, `Nouvelle combinaison pour ${teamName || 'notre équipe'} : ouvre le lien, choisis ton nom et découvre ta mission.`);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <>
      <DialogHeader className="pr-8 text-left">
        <DialogTitle ref={title} tabIndex={-1} className="outline-none">{localText('Bereit für den Teamchat', "Prêt pour le groupe de l’équipe")}</DialogTitle>
        <DialogDescription>
          {localText('Der Standard ist veröffentlicht. Dieser Link bleibt gleich und zeigt immer alle veröffentlichten Standards.', "La combinaison est publiée. Ce lien reste le même et montre toujours toutes les combinaisons publiées.")}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        {/* Eigener Tipp: Nach dem Warten auf den Server blockiert der Browser das Teilen sonst. */}
        {canShare
          ? <Button type="button" className="min-h-12" onClick={() => void navigator.share({ title: 'SETPIECE', text: message, url }).catch(() => {})}><Share2 className="mr-2 size-4" aria-hidden="true" /> {localText('Teilen', "Partager")}</Button>
          : <Button asChild className="min-h-12"><a href={`https://wa.me/?text=${encodeURIComponent(`${message} ${url}`)}`} target="_blank" rel="noreferrer noopener"><Share2 className="mr-2 size-4" aria-hidden="true" /> WhatsApp</a></Button>}
        <Button type="button" variant="outline" className="min-h-12" onClick={async () => setCopyState(await copyText(url) ? 'copied' : 'failed')}>
          {copyState === 'copied' ? <Check className="mr-2 size-4" aria-hidden="true" /> : <Copy className="mr-2 size-4" aria-hidden="true" />}
          {copyState === 'copied' ? localText('Link kopiert', "Lien copié") : localText('Link kopieren', "Copier le lien")}
        </Button>
      </div>
      {copyState === 'failed' && <Failure>{localText('Kopieren ging nicht. Halte den Link unten gedrückt und kopiere ihn selbst.', "Copie impossible. Maintiens le lien ci-dessous et copie-le toi-même.")}</Failure>}
      <div className="flex items-center gap-3">
        <div className="shrink-0 rounded-xl bg-white p-2"><QRCodeSVG value={url} size={96} aria-label={localText('QR-Code zum Teamlink', "Code QR du lien de l’équipe")} /></div>
        <p className="min-w-0 select-all break-all rounded-lg bg-black/20 px-3 py-2 text-xs text-muted-foreground">{url}</p>
      </div>
    </>
  );
}
