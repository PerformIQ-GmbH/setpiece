import { Link } from 'wouter';
import { LANG } from '@/lib/i18n';
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background">
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2">
            <AlertCircle className="h-8 w-8 text-red-500" />
            <h1 className="text-2xl font-bold">{LANG === 'fr' ? '404 – Page introuvable' : LANG === 'de' ? '404 – Seite nicht gefunden' : '404 Page Not Found'}</h1>
          </div>

          <p className="mt-4 text-sm text-muted-foreground">
            {LANG === 'fr' ? 'Cette page n’existe pas ou a été déplacée.' : LANG === 'de' ? 'Diese Seite existiert nicht oder wurde verschoben.' : 'This page does not exist or has moved.'}
          </p>
          <Link href="/" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">
            {LANG === 'fr' ? 'Vers l’accueil' : LANG === 'de' ? 'Zur Startseite' : 'Go to the start page'}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
