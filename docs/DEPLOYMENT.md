# Deployment und Betriebsabnahme

Ein Release braucht einen zugeordneten Git-Commit, grüne Checks und die nachfolgenden Betriebsbelege. Der tatsächliche Stand steht in [STATUS](STATUS.md); diese Checkliste behauptet keine bereits erledigte Prüfung.

## Umgebung und Secrets

| Konfiguration                                                      | Verwendung und Prüfung                                                                                                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Node 24, pnpm 11.25.0                                              | Vor Frozen-Install und Build bestätigen                                                                                                                      |
| `PORT`, `BASE_PATH`                                                | Vite benötigt beides bereits beim Build; `BASE_PATH=/` für die Hauptdomain. API erhält ihren eigenen Runtime-Port                                            |
| `NODE_ENV=production`                                              | Für Release-Build und API-Runtime setzen                                                                                                                     |
| `DATABASE_URL`                                                     | Geschützt konfigurieren; Entwicklungs-, Test- und Produktivdatenbank eindeutig trennen                                                                       |
| `REPLIT_CONNECTORS_HOSTNAME`, `REPL_IDENTITY` / `WEB_REPL_RENEWAL` | Von Replit bereitgestellte Identität für Stripe/Resend; Werte nie in Logs oder Git kopieren                                                                  |
| `REPLIT_DEPLOYMENT`                                                | Der Stripeclient wählt bei `1` die Connector-Umgebung `production`, sonst `development`. Das ersetzt keine Prüfung des tatsächlichen Stripe-Test-/Live-Modus |
| `REPLIT_DOMAINS`, `REPLIT_DEV_DOMAIN`, `ALLOWED_ORIGINS`           | Routing, Webhookziel und erlaubte Browserursprünge kontrollieren; keine ungeprüfte fremde Domain aufnehmen                                                   |
| `APP_DOMAIN`, optional `APP_BASE_PATH`                             | Stripe-Rückkehr-/Portal-URL mit der tatsächlichen Domain und dem Mount-Pfad abgleichen                                                                       |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                         | OAuth-Client und erlaubte Callback-URLs für die jeweilige Umgebung bestätigen                                                                                |

Stripe und Resend werden über die bestehenden Replit-Verbindungen geladen. Für Resend den freigegebenen Absender und tatsächliche Zustellung prüfen. Keine zusätzlichen frei erfundenen API-Key-Variablen einführen.

`ADMIN_SECRET` ist abgeschafft. Den veröffentlichten Wert in **Development, Deployment, gemeinsam genutzten Variablen und alten Secrets** entfernen; eine mögliche anderweitige Wiederverwendung rotieren. Entfernen aus `.replit` allein genügt nicht. Die frühere Adminroute darf keine Teamfreischaltung mehr ermöglichen; die Regression erwartet `404`. Den alten Wert weder hier noch in Belegen wiederholen.

## Build, Daten und Wiederherstellung

1. Finalen Branch/Commit festhalten und die README-Checks mit Frozen-Install ausführen. Die CI verwendet nur eine leere Wegwerf-Datenbank und den Entwicklungsserver, sie prüft weder den gebauten Server noch die Produktion. Die Playwright-Tests unter `tests/e2e` erst nach Einrichtung einer eigenen Test-App mit isolierter Testdatenbank ausführen.
2. Vor der Veröffentlichung Datenbankziel und vorhandene Start-Schreibvorgänge prüfen: Der API-Start führt keine Stripe-Einrichtung, DDL oder Vorlagen-Seeds aus. Schemaänderungen erfolgen ausschliesslich als geprüfte Migration; kein pauschaler `drizzle-kit push --force`.
3. Vor jedem Release, der Daten oder Startlogik betrifft, einen konsistenten PostgreSQL-Backupstand erzeugen und verschlüsselt ausserhalb des Repo ablegen. Zeitpunkt, Quellumgebung, Werkzeugversion, Speicherortreferenz und Dateiprüfsumme dokumentieren; keine Verbindungszeichenfolge oder Dateninhalte in Git.
4. Den Backupstand in eine **neue isolierte Wiederherstellungsdatenbank** einspielen. Tabellen, Zeilenanzahlen und Beziehungen der Kernobjekte vergleichen und den Trainer-/Spielerablauf dort prüfen. Restore-Ziel vor jedem schreibenden Befehl nachweisen. Erst ein erfolgreicher Restore bestätigt die Wiederherstellbarkeit.
5. Replit-Deployment mit Commit und Deployment-ID zuordnen. Bei Fehlern vorherigen kompatiblen Build wiederherstellen; eine Produktionsdatenbank nicht beiläufig zurücksetzen. Datenrestore braucht einen geprüften Verlustzeitraum und die dafür nötige Freigabe.

Für den Backup-/Restorelauf können PostgreSQLs `pg_dump --format=custom` und `pg_restore --exit-on-error --no-owner` mit geschützten Verbindungsparametern verwendet werden. Toolausgabe auf Fehler prüfen. Backupdateien und Playwright-Sitzungen niemals als öffentliches CI-Artefakt hochladen.

Der pauschale Datenbankschema-Push wurde aus `scripts/post-merge.sh` entfernt; der Hook führt nur noch den Frozen-Install aus. Automatischer Merge oder erfolgreicher Build darf kein ungeprüftes Schema-Push auslösen. Der API-Start wurde von Schemaänderungen, Stripe-Einrichtung und Seeding befreit. Bei einer später geplanten Migration gehören genaue SQL-/Schemaänderung, Test auf Kopie, Backup und Rückweg in denselben Releaseauftrag.

## Stripe im Testmodus und in Produktion

| Abnahme                 | Konkreter Nachweis                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zuordnung               | Konto/Organisation, Connector-Umgebung, Test-/Live-Modus, SETPIECE-Produkte und Preise dokumentieren; andere PerformIQ-Angebote unberührt lassen               |
| Erstkauf                | Im Testmodus Checkout, Rückkehr und tatsächliche Teamfreischaltung prüfen; ein Redirect allein ist kein Erfolg                                                 |
| Fehler und Wiederholung | DB-Schreibfehler provozieren: Webhook meldet Fehler, Wiederholung stellt den Zustand her. Doppelte/verspätete Ereignisse und parallele Checkoutversuche prüfen |
| Aboänderungen           | Fehlgeschlagene Rechnung, Kündigung und Reaktivierung mit dem aktuellen Stripezustand abgleichen; falsches Team/falscher Preis darf keinen Zugriff erhalten    |
| Livekonfiguration       | Webhookdomain, Ereignisse, Signaturprüfung und zugehörige Livepreise kontrollieren. Keine echte Livezahlung allein zur Prüfung durchführen                     |

### Stripe-Einrichtung per Skript (einmal Test, einmal Live)

Entscheid Vince 24.11.2026: Schema `stripe`, verwalteter Webhook auf `https://<domain>/api/billing/webhook`, Produkte Solo Coach (CHF 8) und Team (CHF 19) und optional der Startrabatt werden mit `scripts/src/stripe-setup.ts` eingerichtet, nicht beim App-Start. Das Skript ist idempotent, zeigt zuerst Stripe-Konto-ID und Modus (keine Schlüssel) und bricht ab, wenn der Schlüssel nicht zu `--mode` passt. `--promo-code <CODE>` legt den Coupon «Erster Monat gratis» (100 %, 1 Monat, nur Solo Coach und Team) und den Code an: nur Erstkunden, gültig bis 31.01.2027 23:59:59 Europe/Zurich. Bestehende abweichende Coupons/Codes werden nicht überschrieben, sondern führen zum Abbruch.

Im Replit-Shell des Projekts, immer erst Trockenlauf, Ausgabe (Konto, Modus, geplante Anlagen, zu ersetzende Webhooks) prüfen, dann ohne `--dry-run` wiederholen:

```bash
# 1. Test (Connector-Umgebung development, Entwicklungsdatenbank aus der Shell)
pnpm --filter @workspace/scripts stripe-setup --domain <dev-domain> --mode test --promo-code <CODE> --dry-run
pnpm --filter @workspace/scripts stripe-setup --domain <dev-domain> --mode test --promo-code <CODE>
# Testabnahme gemäss Tabelle oben (Checkout mit Code im Testmodus, Freischaltung, Kündigung)

# 2. Live erst nach Produktions-Backup (Abschnitt «Build, Daten und Wiederherstellung»)
read -rs PROD_DATABASE_URL   # Produktions-Verbindung einfügen, erscheint nicht in der Historie
REPLIT_DEPLOYMENT=1 DATABASE_URL="$PROD_DATABASE_URL" pnpm --filter @workspace/scripts stripe-setup --domain setpiece.performiq.ch --mode live --promo-code <CODE> --dry-run
REPLIT_DEPLOYMENT=1 DATABASE_URL="$PROD_DATABASE_URL" pnpm --filter @workspace/scripts stripe-setup --domain setpiece.performiq.ch --mode live --promo-code <CODE>
unset PROD_DATABASE_URL
```

`<dev-domain>` ist der Wert von `echo $REPLIT_DEV_DOMAIN`. `REPLIT_DEPLOYMENT=1` wählt die Live-Verbindung des Stripe-Connectors; die Modusprüfung stoppt, falls trotzdem ein Testschlüssel geliefert wird. Meldet der Trockenlauf «Verwalteter Webhook würde ersetzt/gelöscht», gehört dieser Endpunkt zu prüfen: stripe-replit-sync löscht andere von ihm verwaltete Endpunkte im Konto. Nur wenn es ein alter SETPIECE-Endpunkt ist, den Schreiblauf mit `--replace-old-webhooks` wiederholen; sonst stoppen. Bezahlte Abschlüsse bleiben gesperrt, solange `SETPIECE_PILOT_ENABLED=true` gilt.

Synthetische Regressionen ergänzen diese Abnahme, ersetzen aber keine Prüfung der verbundenen Dienste. Eine Runtime, die nach fehlgeschlagener Stripe-Initialisierung weiterläuft, gilt nicht automatisch als funktionsfähige Bezahlumgebung.

## Admin-Bereich (`/admin`)

Beschreibung und Kennzahlen: [ADMIN](ADMIN.md).

- **Variable:** `PLATFORM_ADMIN_EMAILS` (Komma-getrennt, zum Beispiel `admin@performiq.ch`) für den API-Server in Deployment und Entwicklung setzen, danach neu deployen. Zählt nur mit bestätigter E-Mail. Ohne Variable antworten alle `/api/platform-admin/*`-Routen mit 403.
- **Migration:** `lib/db/migrations/20261127_complimentary_access.sql` ist additiv (zwei neue Tabellen `complimentary_access` und `complimentary_access_events`) und wurde auf keiner Datenbank angewandt. Nach Backup in Entwicklung und Produktion gezielt ausführen; Replit-Vorschläge zum Löschen von Tabellen nicht bestätigen. Rückweg: beide Tabellen löschen. Ohne Migration laufen Teamabfragen und Kennzahlen weiter, Benutzersuche und Gratiszugang melden Fehler.
- **Prüfschritte nach dem Deployment:** (1) Abgemeldet `GET /api/platform-admin/stats` ergibt 401. (2) Mit einem normalen Konto 403. (3) Mit `admin@performiq.ch` (E-Mail bestätigt) erscheint «Admin» im Menü und `/admin` zeigt Zahlen. (4) Testteam: Gratiszugang vergeben, Plan in Einstellungen prüfen, widerrufen; Protokollzeile in `complimentary_access_events` kontrollieren. Keine echten Spielerdaten dafür verwenden.

## KI-Import und MCP im Team-Tarif

Seit dem Entscheid vom 29.12.2026 gibt es keine Probephase mit einzelnen Teams. Vor dem Livegang ersetzt die Abnahme mit 30 Skizzen (siehe [STATUS](STATUS.md)) den Vergleich mit vier Teams.

Zuerst ein Backup und eine isolierte Testdatenbank bereitstellen. Die additiven Migrationen `20261202_ai_drafts.sql` und `20261202_mcp_connections.sql` anwenden, bevor der Import aktiviert wird. Die Produktivfreigabe für den Bildanbieter richtet sich nach der vereinbarten Verarbeitung von Vereinsmaterial. Im Test fiktive Teams, Rollen und Tafelfotos verwenden.

| Einstellung | Bedeutung |
| --- | --- |
| `SETPIECE_AI_DRAFTS_ENABLED=true` | Foto- und Texteinstieg für berechtigte Trainer im Team-Tarif. Standardmässig aus. |
| `SETPIECE_AI_DRAFTS_TEAM_IDS` | Zur Eingrenzung Team-IDs kommagetrennt setzen. Ein leerer Wert lässt alle berechtigten Teams zu. |
| `SETPIECE_AI_DRAFTS_MONTHLY_LIMIT` | Analysen pro Team und UTC-Kalendermonat. Standard 30. Analyseversuche zählen ab Reservierung, auch bei Zeitüberschreitung oder Abbruch. Lehnt der Anbieter die Anfrage ab (z. B. 402 bei leerem Guthaben), zählt sie nicht; Anbieter und Statuscode stehen als «AI draft provider rejected the request» im Log. |
| `SETPIECE_AI_DRAFTS_GEMINI_API_KEY` und `SETPIECE_AI_DRAFTS_MODEL` | Serverseitige Konfiguration für Foto und Freitext. Vorprobe mit `gemini-3.8-flash`. Der Schlüssel muss aus einem Google-Cloud-Projekt mit aktiver Abrechnung stammen. Das verlangen Googles Bedingungen für Nutzer in der Schweiz, und die Datenschutzseite setzt es voraus. |
| `SETPIECE_AI_DRAFTS_OPENAI_API_KEY` | Ersatzweg über OpenAI, greift nur ohne Gemini-Schlüssel und braucht ein OpenAI-Modell in `SETPIECE_AI_DRAFTS_MODEL`. Vor einem Wechsel die Datenschutzseite anpassen, sie nennt Google. Ohne Schlüssel und Modell können Trainer weiterhin gültiges Entwurfs-JSON einfügen. |
| `SETPIECE_MCP_ENABLED=true` | Separater Schalter für den Remote-Connector. Der Head Coach aktiviert den Zugang danach unter «Einstellungen» für das ausgewählte Team. |
| `SETPIECE_MCP_ORIGIN` | Kanonische HTTPS-Origin der SETPIECE-App ohne Pfad. Fällt auf `https://` + `APP_DOMAIN` zurück. Der Connector verwendet `/mcp`. |
| `SETPIECE_MCP_CLIENTS` | JSON-Liste vorab registrierter Clients. Jeder Client hat `id`, `name`, `redirectUris` und optional `secret` mit mindestens 32 Zeichen. Exakte HTTPS-Callbacks eintragen. Der Server unterstützt PKCE S256, öffentliche Clients (`none`) und optionale Secrets via `client_secret_post`. Für Claude ein Client ohne Secret mit dem Callback `https://claude.ai/api/mcp/auth_callback`. Seine `id` erscheint in den Einstellungen zum Kopieren. |

In Claude «Use your own OAuth client» wählen und die registrierte Client-ID verwenden. Für ChatGPT die Callback-URL aus der Verwaltung dieses Connectors übernehmen. Die beiden echten Workspace-Verbindungen in der Testumgebung einzeln abnehmen. Der OAuth-Dialog bindet jede Verbindung an genau ein Team. Der Widerruf in den SETPIECE-Einstellungen deaktiviert alle Tokens und offenen Autorisierungscodes dieses Teams. Ein neues Passwort deaktiviert alle Verbindungen, die dieses Konto freigegeben hat. [Claude Custom Connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [ChatGPT MCP-Authentifizierung](https://developers.openai.com/plugins/build/auth)

Die Abnahme umfasst Entwurfserstellung per Foto und Text, Wiederholung mit derselben UUID, Import als Variante mit Rollenabgleich, unveränderte Spieleransicht bis zur nächsten Freigabe, Fremdteam, Downgrade, Widerruf, Kontingent und Provider-Ausfall. Die PostgreSQL-Regressionen laufen mit `SETPIECE_AI_TEST_DATABASE_URL` gegen die isolierte Loopback-Datenbank `setpiece_ai_test` in automatisch angelegten Testschemata. Bei der Abnahme Dauer, taktische Korrekturen und Providerverbrauch pro brauchbarem Entwurf erfassen. Der ursprüngliche Ablauf steht im [Pilotplan](PLAN-KI-STANDARDENTWURF-UND-MCP.md).

`SETPIECE_MCP_TEST_BROWSER_CHANNEL=msedge` ergänzt bei laufender isolierter Testdatenbank den echten Browser-POST des OAuth-Dialogs. Der Test fängt die Weiterleitung auf einen fiktiven Client ab.

Zum Pausieren die Flags ausschalten und neu deployen. Für einen dauerhaften Widerruf zuerst die betroffenen Team-Verbindungen entfernen. Die Migrationen können für einen späteren Neustart liegen bleiben.

## Release und Liveabnahme

- PR, Head-SHA und grüne Linux-/Windows-Checks dokumentieren; Reviewer bestätigt Auth-, Zugriffs- und Zahlungsänderungen.
- Der Transfer nach `PerformIQ-GmbH/setpiece` ist bestätigt. Vor Release Teamrechte, GitHub-Checks und Replit-Repo-Verbindung mit dem neuen Repo abgleichen. GitHub-Transfer ist kein Deploymentbeleg.
- Öffentliche Demo, Preise, Kontakt/Datenschutz und Mailzustellung prüfen; fiktiver Trainer → Team → Standard → Rollen → QR/Link → Spieleraufgabe → korrekte Trainer-Rückmeldung auf Mobilgeräten durchlaufen.
- Logout, Nutzerwechsel, Offlinezustand, falsche Rolle und fremdes Team prüfen; keine private Antwort darf beim anderen Nutzer erscheinen.
- Merge-SHA, Replit-Deployment und Liveprüfung mit Zeitpunkt getrennt eintragen. Betreuten Pilot erst nach geschlossenen technischen und betrieblichen Blockern starten; Werbung braucht ihre eigene Geschäftsfreigabe.

## Replit-Budget für diesen Auftrag

**Gesamtobergrenze CHF 80.** Tatsächlichen Verbrauch vor kostenpflichtiger Replit-Arbeit und an Phasengrenzen aus der Abrechnung ablesen. Bei anderer Abrechnungswährung Quelle, Kurs und Zeitpunkt festhalten. Keine automatische Aufladung oder zusätzliche Verpflichtung aus dieser Grenze ableiten.

| Datum      | Arbeit / Beleg                                                                    | Neu bestätigte Kosten CHF | Kumuliert CHF |
| ---------- | --------------------------------------------------------------------------------- | ------------------------: | ------------: |
| 28.10.2026 | Ausgangsstand dieses Auftrags; noch keine zusätzliche Replit-Ausgabe dokumentiert |                      0.00 |          0.00 |

Die Startzeile bestätigt keinen abgelesenen Replit-Kontostand. Aktuelle Abrechnungsansicht, bestehende Nutzung und Restbetrag sind vor kostenpflichtigen Aktionen zu prüfen; unbekannte Kosten nicht als null verbuchen. Das Ledger fortführen und vor Überschreitung stoppen. Vorgeschlagene Werbebudgets aus dem Audit gehören nicht zu diesem Replit-Budget.

## Pilotfreigabe 30.10.2026

Fünf Codes, Solo Coach für ein Team ab Einlösung während 720 Stunden, ohne Zahlungsangaben oder automatische Verlängerung. Produktionsflag SETPIECE_PILOT_ENABLED=true ist in der API-Artefaktkonfiguration festgelegt; vorher Pilotmigration und Hash-Seed anwenden. Die Migration wurde auf der isolierten Wiederherstellung geprüft. Private Einladungen liegen ausserhalb Git. Konten-/Teamdaten bei Ablauf nicht automatisch entfernen. Bestätigte Vorgabe bei Nichtweiterführung: Export anbieten und Team-/Spielerdaten innerhalb der folgenden 30 Tage löschen; zusätzliche manuelle Pilot-Sicherungen maximal 30 Tage. Echte Spielerdaten erst nach abgeschlossener Vereinsvereinbarung und Ausland-/Anbieterprüfung.

Budgetkontrolle 30.10.: bestehender Replit Pro 100, Auto-reload Off, Restguthaben USD 85.22, periodenweiter Verbrauch USD 14.87 für alle Projekte. Kein neuer kostenpflichtiger Replit-Agent beauftragt; Infrastrukturverbrauch ist damit nicht als null oder ausschliesslich diesem Projekt zugeordnet.

## Tatsächlicher Release vom 30.10.2026

App-Commit cb54521825a6a35824b4964ab2683ecdf8a8fc0a ist live. Vorlagenlesezugriff, Health, Authsperren, Pilot-Checkoutblock und Smartphone-Demo auf der öffentlichen Domain verifiziert. Replits automatische Installation verwendet aktuell pnpm 10.26.1; confirmModulesPurge=false erlaubt die nötige nicht-interaktive Neuerstellung generierter Abhängigkeiten. Eigentliche Artefakt-Builds und CI verwenden explizit pnpm 11.25.0. Die Plattforminstallation wurde ohne Terminal und mit Frozen-Lockfile separat geprüft.

Vor späteren Schemaänderungen auch die getrennte Entwicklung berücksichtigen: Replit darf eine ausschliesslich produktiv vorhandene Tabelle sonst als Löschung vorschlagen. Solche Vorschläge stoppen und die geprüfte additive Migration in beiden Umgebungen gezielt abgleichen. Copy development database bleibt ausgeschaltet.
