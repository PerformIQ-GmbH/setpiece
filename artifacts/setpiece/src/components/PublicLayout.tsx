import { LANG, setLangSetting } from '@/lib/i18n';
import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import BrandLogo from '@/components/BrandLogo';

export function PublicFooter() {
  return <footer className="mx-auto mt-16 flex w-full max-w-7xl flex-wrap items-center justify-between gap-5 border-t border-border px-5 py-8 text-sm text-muted-foreground sm:px-8">
    <p>SETPIECE by PerformIQ</p>
    <nav aria-label={LANG === 'fr' ? 'Informations' : 'Informationen'} className="flex flex-wrap gap-x-6 gap-y-3">
      <Link href="/pricing" className="hover:text-foreground">{LANG === 'fr' ? 'Tarifs' : 'Preise'}</Link>
      <Link href="/ki-verbinden" className="hover:text-foreground">{LANG === 'fr' ? 'IA et Claude' : 'KI & Claude'}</Link>
      <Link href="/kontakt" className="hover:text-foreground">{LANG === 'fr' ? 'Mentions légales' : 'Impressum'}</Link>
      <Link href="/datenschutz" className="hover:text-foreground">{LANG === 'fr' ? 'Protection des données' : 'Datenschutz'}</Link>
      <Link href="/agb" className="hover:text-foreground">{LANG === 'fr' ? 'Conditions générales' : 'AGB'}</Link>
    </nav>
  </footer>;
}

export function PublicLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-background text-foreground">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-primary focus:p-3 focus:text-primary-foreground">{LANG === 'fr' ? 'Aller au contenu' : 'Zum Inhalt'}</a>
    <header className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8 sm:py-7">
      <Link href="/" aria-label={LANG === 'fr' ? 'Accueil SETPIECE' : 'SETPIECE Startseite'}><BrandLogo className="h-10 max-[450px]:[&>img:last-child]:hidden" /></Link>
      <nav aria-label={LANG === 'fr' ? 'Navigation principale' : 'Hauptnavigation'} className="flex items-center gap-3 sm:gap-6">
        <button type="button" lang={LANG === 'fr' ? 'de' : 'fr'}
          aria-label={LANG === 'fr' ? 'Deutsch' : 'Français'}
          className="min-h-10 min-w-9 text-sm font-semibold text-primary hover:underline"
          onClick={() => setLangSetting(LANG === 'fr' ? 'de' : 'fr')}>
          {LANG === 'fr' ? 'DE' : 'FR'}
        </button>
        <Link href="/pricing" className="text-sm text-muted-foreground hover:text-foreground">{LANG === 'fr' ? 'Tarifs' : 'Preise'}</Link>
        <Link href="/login"><Button variant="outline" size="sm">{LANG === 'fr' ? 'Se connecter' : 'Anmelden'}</Button></Link>
      </nav>
    </header>
    <main id="main-content">{children}</main>
    <PublicFooter />
  </div>;
}
