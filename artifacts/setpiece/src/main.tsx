import { createRoot } from "react-dom/client";
import { setBaseUrl } from "@workspace/api-client-react";
import App from "./App";
import { captureSignupAttribution } from "./lib/signup-attribution";
import "./index.css";

import { LANG } from './lib/i18n';

if (LANG === 'fr') {
  document.documentElement.lang = 'fr';
  document.title = 'SETPIECE by PerformIQ · À chacun son rôle';
  const description = 'Préparez vos coups de pied arrêtés, partagez les rôles par QR code et vérifiez que chacun a compris sa mission.';
  document.querySelector('meta[name="description"]')?.setAttribute('content', description);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', description);
  document.querySelector('meta[property="og:locale"]')?.setAttribute('content', 'fr_FR');
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', 'SETPIECE by PerformIQ · À chacun son rôle');
  document.querySelector('meta[property="og:image:alt"]')?.setAttribute('content', 'SETPIECE by PerformIQ · Coups de pied arrêtés');
}
setBaseUrl("");
captureSignupAttribution();

createRoot(document.getElementById("root")!).render(<App />);
