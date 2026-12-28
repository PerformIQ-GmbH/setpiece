import { localText } from '@/lib/frEditor';
import React from 'react';
import { hasUnsavedBoard } from '@/lib/boardSync';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  /** Um ganze Seiten: Ändert sich der Wert, versucht es die Seite erneut, zum Beispiel nach Browser-Zurück. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[ErrorBoundary] Caught render error:', error, errorInfo);
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) this.setState({ hasError: false, error: null });
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      const pageFailed = { title: localText("Die Seite konnte nicht geladen werden", "Impossible de charger la page") };
      const message = this.props.resetKey === undefined ? {
        title: localText("Das Spielfeld konnte nicht angezeigt werden", "Impossible d’afficher le terrain"), text: localText("Deine Zeichnung ist noch da.", "Ton schéma est toujours là."),
        label: localText("Nochmals versuchen", "Réessayer"), action: () => this.setState({ hasError: false, error: null }),
      } : hasUnsavedBoard() ? {
        ...pageFailed, text: localText("Deine Zeichnung ist noch nicht gespeichert. Prüfe deine Internetverbindung und geh zurück.", "Ton schéma n’est pas encore enregistré. Vérifie ta connexion et reviens en arrière."),
        label: localText("Zurück", "Retour"), action: () => window.history.back(),
      } : {
        ...pageFailed, text: localText("Prüfe deine Internetverbindung und lade die Seite neu.", "Vérifie ta connexion et recharge la page."),
        label: localText("Seite neu laden", "Recharger la page"), action: () => window.location.reload(),
      };
      return (
        <div role="alert" className="flex items-center justify-center h-full min-h-[60vh] w-full bg-background text-foreground p-8">
          <div className="text-center max-w-md space-y-4">
            <div className="w-12 h-12 rounded-full bg-destructive/20 flex items-center justify-center mx-auto">
              <span className="text-destructive text-xl font-bold">!</span>
            </div>
            <h2 className="text-lg font-bold text-white">{message.title}</h2>
            <p className="text-sm text-muted-foreground">
              {message.text}
            </p>
            <button
              onClick={message.action}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              {message.label}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
