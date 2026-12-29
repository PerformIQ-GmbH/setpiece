import { useState } from 'react';
import { Check, Copy, Loader2, QrCode, Share2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { copyText } from '@/lib/copyText';
import { LANG } from '@/lib/i18n';

export function InviteCard({ url, loading, failed, onRetry, teamName }: { url: string; loading: boolean; failed: boolean; onRetry: () => void; teamName: string }) {
  const [copied, setCopied] = useState(false);
  const message = (LANG === 'fr' ? `Rejoins notre équipe ${teamName} sur SETPIECE et complète ton profil. Ça prend une minute : ${url}` : `Tritt unserem Team ${teamName} in SETPIECE bei und trag deine Angaben ein (dauert eine Minute): ${url}`);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  return (
    <section aria-labelledby="invite-title" className="rounded-2xl border border-primary/30 bg-primary/[0.06] p-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15"><QrCode className="size-5 text-primary" aria-hidden="true" /></div>
        <div className="min-w-0">
          <h3 id="invite-title" className="text-sm font-bold text-white">{LANG === 'fr' ? 'Laisse les joueurs s’inscrire' : 'Spieler melden sich selbst an'}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{LANG === 'fr' ? 'Envoie le lien dans le groupe de discussion de ton équipe ou montre le code QR aux joueurs. Chacun indique son nom, son numéro, son pied fort, sa taille, son niveau de jeu de tête, sa vitesse et ses rôles préférés. Tu n’as rien à saisir.' : 'Schick den Link in euren Teamchat oder lass den QR-Code scannen. Jeder Spieler trägt Name, Nummer, starken Fuss, Grösse, Kopfball, Tempo und seine Lieblingsaufgaben selbst ein. Du musst nichts tippen.'}</p>
        </div>
      </div>
      {loading && <p role="status" className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {LANG === 'fr' ? 'Création du lien d’invitation…' : 'Einladungslink wird erstellt …'}</p>}
      {failed && !loading && (
        <div className="mt-4 text-sm">
          <p role="alert" className="text-destructive">{LANG === 'fr' ? 'Impossible de créer le lien d’invitation.' : 'Der Einladungslink konnte nicht erstellt werden.'}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2 min-h-10" onClick={onRetry}>{LANG === 'fr' ? 'Réessayer' : 'Nochmals versuchen'}</Button>
          <p className="mt-2 text-xs text-muted-foreground">{LANG === 'fr' ? 'Tu peux aussi inviter des joueurs plus tard dans « Joueurs ».' : 'Du kannst Spieler auch später unter «Spieler» einladen.'}</p>
        </div>
      )}
      {url && (
        <div className="mt-4 flex flex-col items-center gap-3 sm:flex-row sm:items-center">
          <div className="shrink-0 rounded-xl bg-white p-2.5"><QRCodeSVG value={url} size={128} aria-label={LANG === 'fr' ? 'Code QR pour l’inscription des joueurs' : 'QR-Code zur Anmeldung der Spieler'} /></div>
          <div className="w-full min-w-0 space-y-2">
            <p className="break-all rounded-lg bg-black/20 px-3 py-2 text-xs text-muted-foreground">{url}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={async () => { setCopied(await copyText(url)); setTimeout(() => setCopied(false), 2000); }}>
                {copied ? <><Check className="mr-1.5 size-4" /> {LANG === 'fr' ? 'Copié' : 'Kopiert'}</> : <><Copy className="mr-1.5 size-4" /> {LANG === 'fr' ? 'Copier le lien' : 'Link kopieren'}</>}
              </Button>
              {canShare
                ? <Button type="button" variant="outline" className="min-h-11" onClick={() => void navigator.share({ title: 'SETPIECE', text: message, url }).catch(() => {})}><Share2 className="mr-1.5 size-4" /> {LANG === 'fr' ? 'Partager' : 'Teilen'}</Button>
                : <Button asChild variant="outline" className="min-h-11"><a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer noopener"><Share2 className="mr-1.5 size-4" /> WhatsApp</a></Button>}
            </div>
            <p className="text-xs text-muted-foreground">{LANG === 'fr' ? 'Le lien reste valable jusqu’à sa révocation dans « Joueurs ».' : 'Der Link gilt, bis du ihn unter «Spieler» widerrufst.'}</p>
          </div>
        </div>
      )}
    </section>
  );
}
