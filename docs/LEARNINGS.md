# Learnings

- **29.12.2026 · Videoaufnahme:** Konva setzt die Zeichenfläche einer entfernten Ebene auf 0. Ebenen beim Aufnehmen in jedem Bild neu lesen, nicht einmal am Anfang merken.
- **25.12.2026 · Doppeltippen:** `disabled={mutation.isPending}` sperrt einen Knopf erst mit dem nächsten Bildaufbau, auf ausgelasteten Geräten bis zu 250 ms später. Wo ein zweiter Eintrag schadet, zuerst im Handler `queryClient.isMutating({ mutationKey })` prüfen.
- **25.12.2026 · Tariflimits:** Was unter ein Limit fällt, nur über `createWithinPlan` anlegen. Es sperrt die Teamzeile, zählt und legt an. Bei `null` ist die Antwort schon verschickt, danach nichts mehr senden.
- **25.12.2026 · Datenbankverbindungen:** `pool.on('error')` gilt nur für ruhende Verbindungen. Eine Verbindung in Gebrauch braucht einen eigenen Zuhörer, sonst beendet ein Abbruch den Server (`lib/db/src/index.ts`).
- **25.12.2026 · Testdatenbank:** Ein Testschema darf `public` nicht im `search_path` haben, sonst findet der Test Tabellen, die gerade fehlen sollen. Namensfilter von `node --test` erreichen verschachtelte Tests nicht, die Datei immer ganz laufen lassen.
- **25.12.2026 · Browsertests:** Chrome läuft in der CI auf Englisch. Jeder Browserkontext braucht `locale: 'de-CH'`, am besten über `artifacts/setpiece/tests/app-page.mjs`. Der Server hat eine Zeichnung, bevor die Seite davon weiss: Vor dem Verlassen des Editors auf «Gespeichert» warten, sonst speichert er nochmals.
- **25.12.2026 · Elemente messen:** Ein Effekt, der ein Element misst, muss von dem Zustand abhängen, der es anzeigt. Der Editor zeigt auch bei schon geladenen Daten zuerst den Ladebildschirm; hängt der Effekt nur an den Daten, misst er beim zweiten Öffnen nie.
- **25.12.2026 · Zeilen sperren:** `FOR UPDATE` auf `users` hält auch jede Anfrage auf, die nur auf das Konto verweist, und kann sich mit ihr verklemmen. `no key update` reicht. Bei Spieltagen immer zuerst die Standards nach `id` sperren, dann den Spieltag.
- **25.12.2026 · Zeichnung speichern:** In `boardData` liegen neben der Zeichnung auch Resultate und die veröffentlichte Fassung. Jeder Schreibweg liest den Standard frisch und schickt `expectedVersion` mit; Listenabfragen sind bis zu fünf Minuten alt. Antwort 409 mit `board_changed` heisst nicht immer fremde Zeichnung, auch die eigene Antwort kann verloren gegangen sein. Zuerst mit `isSameBoard` vergleichen, dann fragen.
- **25.12.2026 · Von selbst neu laden:** Eine ungespeicherte Zeichnung liegt nur im Speicher der Seite. Vor jedem automatischen Neuladen und jedem Sprung zur Anmeldung `hasUnsavedBoard()` prüfen, vor dem Weiterverwenden nach einer neuen Anmeldung `ownsBoards()`. Beim Schliessen nie ohne `expectedVersion` schreiben.
- **25.12.2026 · Seite verlassen:** Am iPhone gibt es keine Nachfrage beim Schliessen (`beforeunload`). Das letzte brauchbare Signal ist `visibilitychange` auf `hidden`, dann sofort speichern. Startet eine Anfrage erst bei `pagehide`, geht sie beim Neuladen am Service Worker verloren. Unsere Browsertests blockieren ihn und zeigen das nicht, deshalb am gebauten Server prüfen.
- **25.12.2026 · Release:** Offene Tabs laden Dateien der alten Version nach, die es nicht mehr gibt. Neue Seiten in `App.tsx` immer über das dortige `lazy` einbinden, es lädt einmal neu.
- **25.12.2026 · Listen in Schubladen:** Solange eine Schublade oder ein Dialog offen ist, nimmt alles ausserhalb keine Tipps an. Auswahllisten darin im Fluss darstellen, nicht als Portal in `document.body`. Mit Touch-Emulation prüfen, am Laptop fällt es nicht auf.
- **25.12.2026 · Stripe Checkout:** Eine offene Checkout-Sitzung lässt sich 24 Stunden lang bezahlen. Zuerst Sitzungen anderer Pläne mit `expire` beenden, dann nach Abos suchen, erst dann eine neue anlegen. Eine gerade bezahlte Sitzung lehnt Stripe beim Beenden ab. Kein fester Idempotenzschlüssel: Stripe wiederholt damit auch eine Fehlerantwort.
- **22.12.2026 · Zuweisungen:** `PUT …/assignments` lässt fehlende Felder unverändert, `null` entfernt Ersatzspieler oder Notizen. Wer ein Feld leeren will, muss `null` senden.
- **21.12.2026 · Phasenpositionen:** `loadBoardData` füllt jede Phase mit eigenen Positionen. Wird ein Marker nur in einer Phase verschoben, springt er beim Abspielen zurück. Die Demo nutzt deshalb `moveMarker` aus `lib/setPiecePlayback.ts`: Es verschiebt den Marker für alle Phasen, in denen er stehen bleibt, samt Laufwegen und Pässen.
- **21.12.2026 · Konva ohne Fläche:** Eine Stage mit Breite oder Höhe 0 wirft beim Zeichnen einen Fehler und reisst die Seite mit. Nullwerte aus dem `ResizeObserver` ignorieren.

- **19.12.2026 · Editor:** Eine Phase besitzt ihre Zeichnungen. Beim Wechsel auch Auswahl, unfertige Zeichnung und Kontextmenü verwerfen. Der Zoom darf die Bildschirmdistanz zum Radierziel nicht vergrössern. Eine Bewegung vom Ball zurück auf denselben Punkt darf keinen geraden Pass speichern. Die Wiedergabe überspringt solche Altbestände.

Dauerhafte technische Fallstricke kurz halten. Aktuelle Aufgaben gehören in STATUS, Geschäftsentscheide in DECISIONS.

- **14.12.2026 · Einwurfkamera:** Fokus als Ansichts-Transformation derselben Feldgeometrie speichern. Gespeicherte Feldkoordinaten beziehen sich weiterhin auf das ganze Feld. Kamerawechsel dürfen eine laufende Zeichengeste nicht verschieben. Fang- und Löseabstand für Pfeile in Bildschirmpixeln bestimmen.

- **03.12.2026 · Stripe-Webhooks:** Das Stripe-SDK kennzeichnet ungültige Signaturen über `error.type`. Der allgemeine `error.name` lautet bei diesem SDK-Fehler `Error`. Die SETPIECE-API liefert 400 für ungültige Signaturen und 500 für erneut zustellbare Verarbeitungsfehler.

- **30.11.2026 · Spielerbeitritt:** Ein vorhandener Name verhindert eine zweite Selbstregistrierung im selben Team. Die Rückkehrmeldung braucht den teamspezifisch gehashten Browserbeleg aus `player_join_keys`. Der Beleg bleibt getrennt von öffentlichen API-Antworten und bestehenden Spieler-Projektionen.
- **30.11.2026 · Druck:** Export-Marker nach der tatsächlich gerenderten Spielfeldgrösse skalieren. Tests für geometrische Positionen sollten die Markertypen anhand stabiler Merkmale erkennen, da sich die Grösse unabhängig von der Geometrie ändern kann.
- **30.11.2026 · PDF-Pfeile:** Vektorpfade zwischen Spielfeldbild und transparentem Markerbild zeichnen. So bleiben die Linien beim Vergrössern scharf, und Marker decken gebundene Endpunkte weiterhin korrekt ab.
- **30.11.2026 · Editor-Feedback:** Flüchtige Pfeilgeometrie im Zeigerereignis direkt an der Konva-Form setzen. Ein zusätzlicher Animationsframe vor der Änderung lässt Griff und Linie beim Ziehen auseinanderlaufen. Geometrie und Bindung beim Loslassen gemeinsam speichern.

- **26.11.2026 · Vorlage übernehmen:** `POST /teams/:id/set-pieces` mit `templateId` legt die Rollen der Vorlage selbst an und schreibt die Zeichnung auf die neuen Rollen-IDs um. Clients dürfen keine Rollen nachlegen (das alte Onboarding verdoppelte sie), sondern lesen sie mit `getSetPiece`.
- **26.11.2026 · Mobile Browserprüfung:** Mit `isMobile` vergrössert Chromium `innerWidth`, sobald etwas überläuft. Überlauf deshalb gegen die feste Breite (390) messen und Elemente mit `right > 390` auflisten. `vite preview` liefert den letzten Build: vor der Prüfung mit `PORT` und `BASE_PATH` neu bauen.

- **04.11.2026 · Zeicheninteraktion:** Auswahlgriffe müssen über Spieler-Markern liegen, sonst greift man den Spieler statt des gebundenen Endpunkts. Schwebende Leisten mit ihrer tatsächlichen Höhe ausserhalb der Griffe positionieren. Nach Werkzeugwahl muss ein Feldklick den Tastaturfokus zurück auf das Canvas setzen; Texteingaben und Dialoge behalten ihre native Bedienung.

- **31.10.2026 · Editor:** Zeitliche Phasen und alternative Varianten sind unterschiedliche Strukturen. Gegner/Ball/Torwart sind aktuell global positioniert; Alternativen brauchen unabhängige Positionen und versionierte Spielerbestätigungen. Interaktionsfehler im echten Editor nachstellen: Der vermutete Radiererfehler war durch bestehendes Layer-Hit-Testing bereits behoben, während Auswahl-Drag und Farbregler widersprüchlich bleiben.

- **28.10.2026 · Versionen:** Node 24 und die pnpm-Version aus package.json verwenden. Ein pnpm-Majorwechsel kann Workspace-Einstellungen, Peerauflösung und Lockfileverhalten verändern; Installation und Build gemeinsam prüfen.
- **28.10.2026 · Windows:** Native Buildpakete müssen für das Betriebssystem erlaubt sein. Ein Windows-Binaryfehler beweist keinen Fehler des Linux-/Replit-Builds; beide Zielsysteme separat prüfen.
- **28.10.2026 · Codegenerierung:** OpenAPI ist Quelle für generierte Clients und Zod-Schemas. Zusätzliche Schemaexporte nicht unter gleichem Namen über den Paketindex erneut exportieren.
- **28.10.2026 · Identität:** Eine Registrierung oder ein gecachter Loginstatus beweist keinen Kontobesitz. Bestehende Identitäten, aktuelle Sitzungen und Team-/Rollenbezug serverseitig prüfen.
- **28.10.2026 · Billing:** Webhook-Verarbeitung erst nach erfolgreicher App-Persistenz quittieren. Aktuellen Stripe-Zustand verwenden, damit Wiederholungen und verspätete Ereignisse konsistent bleiben.
- **28.10.2026 · Offline:** Auth-, Zahlungs- und private API-Antworten nicht im Serviceworker speichern. Logout und Nutzerwechsel müssen lokale private Daten beseitigen.
- **28.10.2026 · Testdaten:** Die bestehende Playwright-Einrichtung schreibt direkt in ihre Datenbank. Eine Development-Domain ist kein Nachweis einer isolierten Datenbank.
- **28.10.2026 · Release:** Build, Merge und Deployment sind verschiedene Belege. Auch ein Serverstart kann bestehende Migrationen und Seeding auslösen; vor Veröffentlichung Backup und Wiederherstellung prüfen.

- **29.10.2026 · Spielfeld:** Meter auf beiden Achsen gleich skalieren; Linien, Marker, Snap und Eingaben über dieselbe Feldtransformation abbilden. Kategorie-Resolver mit realen Enumwerten testen, nicht nur künstlichen Kurzbezeichnungen.

## Replit-Veröffentlichung am 30.10.2026

- Replit vergleicht Entwicklungsschema und Produktionsschema. Eine nur produktiv angelegte Tabelle kann als DROP TABLE vorgeschlagen werden. Additive Änderungen nach Backup/Restore gezielt in beiden Umgebungen abgleichen; Löschvorschläge nicht pauschal bestätigen und keine Entwicklungsdaten nach Produktion kopieren.
- Home ausserhalb des Workspace war nach Neustart flüchtig. Backups nicht dort als dauerhaft gesichert ansehen. Verschlüsselte lokale Kopie ausserhalb Git mit Hash-/Entschlüsselungsprüfung anlegen. Temporäre Wiederherstellungsdaten vor dem Deployment aus dem Projekt entfernen.
- Replits interner Installer 10.26.1 läuft vor Artefakt-Buildbefehlen und übernimmt Produktionsvariablen nicht zwingend. confirmModulesPurge=false in pnpm-workspace.yaml löste ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY; Frozen-Install mit geschlossener Standardeingabe wirklich prüfen. Artefaktbefehle bleiben auf pnpm 11.25.0 gepinnt.
- Öffentliche Fonts, Icons und Manifest über Vites BASE_URL adressieren, damit direkte Spielerlinks sie finden. Gebaute HTML-Pfade prüfen.

- **02.12.2026 · OAuth im Browser.** Chromium kann bei Formular-POST mit `Referrer-Policy: no-referrer` auch für denselben Origin `Origin: null` senden. `same-origin` erhält den prüfbaren Origin und gibt beim externen Callback den Referrer nicht weiter. Den echten Formular-POST im Browser prüfen.
- **02.12.2026 · Gebaute App aus dem Worktree.** Express kann einen absoluten `sendFile`-Pfad unter `.codex` als Dotfile behandeln. Bei festen App-Dateien den Dateinamen relativ zum bekannten `root` übergeben und gebaute Deep Links aus einem versteckten Elternordner testen.

- 27.12.2026 · Bei kurzen Eckbällen die Nummern über Totale und Nahaufnahme verfolgen. Der Eckschütze kann selbst die Hereingabe spielen. Die Folge der Ballbesitzer und die Startpositionen im jeweiligen Folgeschritt gemeinsam testen.
