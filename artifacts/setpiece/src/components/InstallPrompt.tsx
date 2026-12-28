import { LANG } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Download, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';

export function InstallPrompt() {
  const { canInstall, triggerInstall, bannerDismissed, dismissBanner } = useInstallPrompt();

  if (!canInstall || bannerDismissed) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 50 }}
        className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-80 z-50"
      >
        <div className="bg-card border border-border rounded-2xl p-4 shadow-2xl backdrop-blur-md">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
              <Download className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm text-white">{LANG === 'fr' ? 'L’appli SETPIECE' : 'SETPIECE als App'}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{LANG === 'fr' ? 'Ouvre SETPIECE depuis ton écran d’accueil.' : 'Öffne SETPIECE direkt vom Startbildschirm.'}</p>
            </div>
            <button type="button" aria-label={LANG === 'fr' ? 'Fermer ce message' : 'Hinweis schliessen'} onClick={dismissBanner} className="-m-3 p-3 text-muted-foreground hover:text-white transition-colors">
              <X className="h-4 w-4" />
            </button>
          </div>
          <Button size="sm" className="w-full mt-3" onClick={triggerInstall}>
            {LANG === 'fr' ? 'Installer l’application' : 'App installieren'}
          </Button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
