# Status · SETPIECE

## Livegang 422a3e6 · 30.12.2026, 19:45 Uhr

- **Live:** PR #61 bis #69 (`422a3e6`), Revision `setpiece-production-main-422a3e6`, 100 % des Traffics, Image `sha256:f30b7f851e1fe8f6c512e2c88b34142b7e48a52a7b29f5d6c82a654ca51689f4`. Schriftliche Freigabe von Vince. Keine Migration. Backup vorher erstellt (`1798656173493`). Rückweg: `setpiece-production-main-7cdb6c6`.
- **Abnahme in der Testumgebung** mit demselben Image und fiktivem Team, Revision `setpiece-staging-abnahme-422a3e6` (0 % Traffic), über die API: Anmeldung, Aufgebot und Gegenspieler speichern, Spielerlink nur mit dem eigenen Gegenspieler, Spieltag übernehmen und bearbeiten, Spieler löschen, Komprimierung und Caching. Das Team «FC Abnahme 422a3e6» liegt noch in der Testdatenbank.
- **Live geprüft, nur lesend:** Health, Startseite, Login-Seite, Preise und Demo, 401 ohne Anmeldung, Komprimierung und Caching, keine Warnungen in den ersten vier Minuten.
- **Abweichung:** Die Produktionsrevision war vor dem Umschalten nicht über eine eigene Adresse erreichbar. Health und Startseite wurden darum direkt nach dem Umschalten geprüft.
- **Nicht geprüft:** die neuen Oberflächen von Hand auf der Live-Seite, echte Handys, Safari, Einfügen aus einem echten Excel und der Ausdruck.

## Spieltag: sicherer speichern, besser bedienbar · 30.12.2026

- **Stand:** PR #69, live seit 30.12.2026. `MatchdaySquadSection.tsx` und `MatchdayAbsences.tsx` lesen das Aufgebot vor dem Speichern frisch, `routes/players.ts` entfernt gelöschte Spieler auch aus `squad.marking`.
- **Barrierefreiheit:** Trainerseiten und Dialoge bei 390 und 1280 Pixeln mit axe geprüft. Offen sind nur Knöpfe, deren vorgelesener Name vom sichtbaren Text abweicht (Vorlagen, Abspielen im Editor).
- **Grenze:** Ändern zwei Trainer gleichzeitig dieselbe Liste, gilt weiterhin der letzte Stand.
- **Regression** mit erfundenen Daten: `matchday-flows.test.mjs`, `security-domain.test.mjs`.

## Kader als Liste einfügen · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 freigegeben. Merge und Livegang einzeln.
- **Stand:** PR #65, live seit 30.12.2026. Nur Oberfläche: `RosterPasteDialog.tsx`, Erkennung in `lib/rosterPaste.ts`.
- **Regeln:** Gleicher Name heisst gleicher Spieler, auch mit vertauschtem Vor- und Nachnamen oder ohne Akzente. Übernommen werden bei bekannten Spielern nur neue Nummern.
- **Grenzen:** Kein Foto-Import, weil Namen von Junioren sonst an einen KI-Anbieter gingen. Doppelte Vornamen ohne Bindestrich landen im Nachnamen und lassen sich in der Vorschau ändern.
- **Regression** mit erfundenen Daten: `scripts/tests/roster-paste.test.mjs`, `artifacts/setpiece/tests/roster-paste.test.mjs`.
- **Nicht geprüft:** echte Handys, Safari und das Einfügen aus einem echten Excel.

## Spieltag nachträglich bearbeiten · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 von Vince freigegeben. Merge und Livegang einzeln.
- **Stand:** PR #69, live seit 30.12.2026. `MatchdayEditDialog.tsx`, Knopf in `MatchdayDetail.tsx`. Der Server konnte es schon, die API-Beschreibung erlaubt jetzt auch das Leeren (`null`).
- **Regeln:** Gesendet wird nur, was sich geändert hat. Aufgebot, Gegenspieler und Änderungen anderer Trainer bleiben unberührt.
- **Regression** mit erfundenen Daten: `artifacts/setpiece/tests/matchday-flows.test.mjs` bei 390 und 1280 Pixeln.
- **Nicht geprüft:** echte Handys und Safari.

## Grösseres Feld auf dem Ausdruck · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 von Vince freigegeben. Merge und Livegang einzeln.
- **Stand:** PR #68, live seit 30.12.2026. Nur Oberfläche: `offscreenPitchRenderer.ts`, `pitchGeometry.ts` (`halfPitchCrop`), `lockerSheetPdf.ts`.
- **Regeln:** Ecken und Freistösse enden knapp hinter dem tiefsten Spieler, Laufweg oder Zone, frühestens nach dem Halbkreis. Alle Phasen eines Standards haben denselben Ausschnitt. Einwürfe bleiben ganz.
- **Regression:** `scripts/tests/print-phase.test.mjs`.
- **Nicht geprüft:** Ausdruck auf einem echten Drucker.

## Spieltag übernehmen · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 freigegeben. Merge und Livegang einzeln.
- **Stand:** PR #63, live seit 30.12.2026. Keine Migration. `POST /teams/:teamId/matchdays` nimmt zusätzlich `copyFrom` entgegen und legt alles in einer Transaktion an.
- **Regeln:** zählt wie jeder Spieltag ins Planlimit. Standards, die nicht mehr zum alten Spieltag gehören, fallen weg. Entwürfe bleiben Entwürfe.
- **Livegang:** Server und Oberfläche zusammen ausliefern. Ein alter Server ignoriert `copyFrom` und legt einen leeren Spieltag an.
- **Regression** mit erfundenen Daten: `app-db.test.mjs` (Rechte, Limit, gleichzeitiges Löschen), `artifacts/setpiece/tests/matchday-copy.test.mjs`, `scripts/tests/matchday-copy.test.mjs`.

## Gegenspieler zuordnen · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 freigegeben. Merge und Livegang einzeln. Baut auf «Ausfälle und Wechsel am Spieltag» auf.
- **Stand:** PR #67, live seit 30.12.2026. Keine Migration: Die Zuordnung steht in `matchdays.squad.marking`.
- **Regeln:** eine Zuordnung pro Spiel für alle Standards in der Abwehr. `GET /p/:token/player/:id` liefert nur den eigenen Gegenspieler und nur bei einem Link mit `matchdayScope`.
- **Livegang:** Server und Oberfläche zusammen ausliefern. Ein offener Tab der alten Version löscht die Zuordnung, wenn er das Aufgebot speichert.
- **Regression** mit erfundenen Daten: `app-db.test.mjs` (Sichtbarkeit), `matchday-flows.test.mjs`, `player-flows.test.mjs`, `scripts/tests/marking.test.mjs`.
- **Nicht geprüft:** echte Handys und Safari.

## Ausfälle und Wechsel am Spieltag · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 freigegeben. Merge und Livegang einzeln.
- **Stand:** PR #62, live seit 30.12.2026. Nur Oberfläche: `MatchdayAbsences.tsx`, Regeln in `lib/absences.ts`.
- **Regeln:** Ersatz ist zuerst der hinterlegte Ersatzspieler, dann der passendste aus der Startelf, dann die Bank. Niemand bekommt zwei Rollen im selben Standard. Ohne gespeichertes Aufgebot zählt nur der Status.
- **Grenzen:** Der Tausch gilt für den Standard, also auch in anderen Spieltagen. Die ursprüngliche Besetzung merkt sich nur das Gerät, auf dem getauscht wurde, bis zum Abmelden.
- **Regression** mit erfundenen Daten: `scripts/tests/absences.test.mjs` und `artifacts/setpiece/tests/matchday-flows.test.mjs`.
- **Nicht geprüft:** echte Handys und Safari.

## Kader am Handy als Karten · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 von Vince freigegeben. Merge und Livegang einzeln.
- **Stand:** PR #64, live seit 30.12.2026. Nur Oberfläche: `Players.tsx` und der Tour-Schritt «Schnell nachtragen».
- **Regeln:** Unter 768 Pixeln Karten statt Tabelle, ohne direktes Ändern in der Liste. Löschen im Bearbeiten-Fenster, am Computer zusätzlich in der Zeile. Die Liste ist nach Erfassung sortiert, vorher sprang ein Spieler nach dem Speichern ans Ende.
- **Regression** mit erfundenen Daten: `artifacts/setpiece/tests/coach-flows.test.mjs` bei 390 Pixeln.
- **Nicht geprüft:** echte Handys und Safari.

## Livegang 7cdb6c6 · 29.12.2026, 23:23 Uhr

- **Live:** PR #57 bis #60 (`7cdb6c6`), Revision `setpiece-production-main-7cdb6c6`, 100 % des Traffics, Image `sha256:382b817ed87e63c65b9c23b1499d5ab7fee25697c726e0758caeb3acf5770262`. Schriftliche Freigabe von Vince. Keine Migration. Backup vorher erstellt (`1798582766510`). Rückweg: `setpiece-production-main-1717332`.
- **Abnahme in der Testumgebung** mit demselben Image und fiktivem Team, Revision `setpiece-staging-abnahme-7cdb6c6` (0 % Traffic), über die API: Anmeldung, Ergebnis mit Spieltag und Gegner eintragen und zurücknehmen, Duplikat, Spielerlink und Spieleransicht ohne Ergebnisse.
- **Live geprüft, nur lesend:** Health, Startseite, Login-Seite, Preise und Demo in Handygrösse, 401 ohne Anmeldung, keine Warnungen in den ersten drei Minuten.
- **Abweichung:** Die Produktionsrevision war vor dem Umschalten nicht über eine eigene Adresse erreichbar. Health und Startseite wurden darum direkt nach dem Umschalten geprüft.
- **Nicht geprüft:** Login mit echtem Konto, die neuen Oberflächen von Hand auf der Live-Seite, echte Handys und Safari.

## Ladezeit, Fehlermeldungen und Französisch · 29.12.2026

- **Stand:** PR #61, live seit 30.12.2026.
- **Ladezeit:** Der Server liefert Programmdateien und API-Antworten komprimiert (`compression`, nach dem MCP-Router). Dateien unter `/assets` tragen eine Kennung im Namen und bleiben ein Jahr im Cache. Lokal gemessen: grösste Programmdatei 682 → 218 kB, Vorlagenliste 487 → 71 kB.
- **Stille Fehler:** Kader-Schnellerfassung, Einladungslinks, Spieltag (hinzufügen, entfernen, löschen, kopieren, PDF), Aufgabenverständnis-PDF und Einstellungen melden jetzt, wenn etwas nicht gespeichert wurde. Ein nicht gespeicherter Wert in der Kaderliste springt auf den alten zurück.
- **Spieltag:** Der fünfte Schritt heisst «Standards freigegeben». Er war schon bisher daran gebunden, hiess aber «Aufgabenverständnis».
- **Quiz:** Ein Tipp knapp neben dem Feld zählt als nächster Punkt auf dem Feld. Vorher geschah nichts, auch beim Schützen an der Eckfahne.
- **Aufgebot:** Beim Löschen eines Spielers verschwindet er auch aus Aufgebot und Schützen aller Spieltage. Vorher zählte er dort weiter. Ältere Einträge bleiben, bis das Aufgebot geleert und neu gesetzt wird.
- **Bestätigungslink:** Ein abgelaufener Link führte Angemeldete ohne Hinweis ins Dashboard, und ein neuer liess sich nirgends anfordern. Die Anmeldeseite erklärt das jetzt und schickt einen neuen.
- **Sprache:** Quizfragen, Meldungen, Tarifhinweise, Links und Druckblätter auch auf Französisch. Konto-Mails auf Deutsch oder Französisch statt Englisch. `scripts/tests/french-language.test.mjs` schlägt fehl, wenn ein deutscher Text ohne französische Fassung dazukommt.
- **Bedienbarkeit:** Formularfelder in Kader, Aufgabenverständnis und Einstellungen sind für Vorleseprogramme beschriftet, ein Tipp auf die Beschriftung öffnet das Feld.
- **Offen:** einzelne deutsche Texte in `MatchdayDetail`, `MatchdaySquadSection` und `PlayerPWA`; Inhalte der meisten Vorlagen gibt es nur auf Deutsch.
- **Nicht geprüft:** echter Mailversand, echte Handys und Safari, Ausdruck der französischen Blätter von Auge.

## Torzone für Ecken und Freistösse · 29.12.2026

- **Stand:** PR #59, live seit 29.12.2026.
- **Umgesetzt**, nur im Frontend: `getGoalView` in `throwInCamera.ts` nutzt die Kamera des Einwurf-Editors auf Handy und Tablet auch für Ecken und Freistösse. Ball und Tor bleiben zusammen sichtbar. Am Computer bleibt der Zoom gleich, die Werkzeugleiste steht neben dem Feld. Gespeicherte Koordinaten sind unverändert.
- **Fehler behoben:** Die Videoaufnahme brach beim ersten Bild ab und blieb auf «Aufnahme» stehen, weil Konva eine beim Abspielen entfernte Ebene leert. Vor der Änderung am Handy bei einer Ecke nachgestellt.
- **Regression** mit erfundenen Daten: `artifacts/setpiece/tests/goal-zone-editor.test.mjs` (390 × 844, 844 × 390, Computer, Video) und `scripts/tests/throw-in-camera.test.mjs`.

## Erinnerung an offene Aufgaben · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 von Vince freigegeben. Merge und Livegang einzeln.
- **Stand:** PR #60, live seit 29.12.2026. Nur Oberfläche: `RemindDialog.tsx`, Knopf in `Readiness.tsx`.
- **Regeln:** Offen heisst «nicht geöffnet» oder «unsicher», gezählt über alle freigegebenen Standards. Die Nachricht enthält keine Namen. Kein automatischer Versand.
- **Regression** mit erfundenen Daten: `artifacts/setpiece/tests/remind-players.test.mjs` bei 390 und 1280 Pixeln.
- **Nicht geprüft:** echte Handys und Safari.

## Englische Texte in der deutschen App · 29.12.2026

- **Stand:** PR #58, live seit 29.12.2026.
- **Ursache:** `localText(original, französisch)` gab auf Deutsch das Original zurück, auch wenn es englisch war. Jetzt läuft es durch das deutsche Wörterbuch in `lib/i18n.ts`.
- **Absicherung:** `scripts/tests/german-language.test.mjs` schlägt fehl, wenn ein englischer Text ohne deutsche Fassung dazukommt.
- **Mitbehoben:** Kopfzeile der Spieltagsseite am Handy und die 404-Seite.
- **Nicht geprüft:** PDF-Ausdruck von Auge und echte Handys.

## Bilanz pro Spiel und Gegner · 29.12.2026

- **Stand:** PR #57, live seit 29.12.2026.
- **Auftrag:** Plan am 29.12.2026 von Vince freigegeben.
- **Umgesetzt:** Ergebnisse werden im Spieltag und im Dashboard für ein bestimmtes Spiel eingetragen und lassen sich zurücknehmen. Die Bilanz trennt Angriff und Abwehr und filtert nach Gegner. Der Spieltag zeigt frühere Ergebnisse gegen denselben Gegner. Auswertung in `artifacts/setpiece/src/lib/outcomes.ts`.
- **Daten:** Keine Migration. Einträge bleiben in `boardData.outcomes` und tragen neu Spieltag, Gegner und Datum. Ältere Einträge erscheinen als «Ohne Spiel».
- **Mitbehoben:** Duplikate, Vorlagen und Spieleransichten enthielten die Ergebnisse des Standards. Freistösse, Einwürfe und Anstösse im Angriff trugen im Spieltag das Kürzel «Def».
- **Regression** mit erfundenen Daten: `scripts/tests/outcomes.test.mjs`, `artifacts/setpiece/tests/matchday-flows.test.mjs` bei 390 und 1280 Pixeln, API-Tests für Duplikat und Spieleransicht.
- **Grenzen:** Wird ein Standard gelöscht, verschwinden seine Ergebnisse. Unterschiedlich geschriebene Gegner («Muster», «FC Muster») bleiben getrennt.
- **Nicht geprüft:** echte Handys und Safari.

## Handskizzen und Claude-Verbindung · live seit 29.12.2026

- **Umgesetzt:** Import für Ecken, Freistösse und Einwürfe, Client-ID in den Einstellungen, Französisch, Datenschutztext. Google Gemini bleibt der Anbieter, OpenAI der Ersatzweg.
- **Positionen:** Bei Fotos nennt die KI nur noch Punkte im Bild und die Ecken der gezeichneten Linien. Die App rechnet daraus die Positionen auf dem Spielfeld (`aiDraftGeometry.ts`). Schräge Fotos und Teilskizzen werden so ausgeglichen.
- **Messung vom 29.12.2026 mit Gemini 3.8 Flash:** 18 fotoähnliche Handskizzen (Notizblock, Whiteboard, Karopapier, Klemmbrett, Schatten, schräg), zweimal gelesen, und 12 gezeichnete Skizzen. Alle 48 Analysen ergaben einen Entwurf. Die eigenen Spieler lagen im Mittel 0,4 Meter daneben, im schlechtesten Fall im Schnitt 1,4 Meter. Bei sechs weiteren, stark unproportional gezeichneten Feldern waren es 2,1 Meter. Vier unlesbare Bilder wurden abgewiesen. Eine Analyse dauerte meist 15 bis 45 Sekunden, höchstens 58.
- **Grenze der Messung:** Die fotoähnlichen Skizzen stammen aus einem Bildmodell von Google, nicht von Trainern. Liegen Laufweg und Pass übereinander oder ein Kreuz auf einem roten Pfeil, fehlt manchmal ein Element.
- **Abnahme in der Testumgebung** am 29.12.2026 mit fiktivem Team, Revision `setpiece-staging-abnahme-1717332` (0 % Traffic):
  - 10 am Computer erzeugte Handskizzen (Ecken, Freistösse, Einwürfe) ergaben 10 Entwürfe in 12 bis 23 Sekunden. Die eigenen Spieler lagen je Skizze im Schnitt höchstens 0,5 Meter daneben, die Gegner 0,6 Meter.
  - Freitext, Speichern, Kontingent und Ablehnung bei leerem Guthaben (402) stimmen. Unlesbare und zu grosse Bilder, fremde Teams und Teams ohne Team-Tarif werden abgewiesen. Spieler sehen den Entwurf nicht.
  - Claude-Verbindung mit PKCE, Entwurf und Widerruf nachgespielt, nicht aus dem echten Claude.
- **Live seit 29.12.2026, 22:06 Uhr:** PR #53 bis #55 (`1717332`), Revision `setpiece-production-main-1717332`, 100 % des Traffics, dasselbe Image wie in der Testumgebung. Import und Claude-Verbindung sind für alle Teams im Team-Tarif eingeschaltet. Backup vorher erstellt, die KI- und MCP-Tabellen waren schon vorhanden. Rückweg: `setpiece-production-main-9ff41cb`.
- **Live geprüft:** Startseite, Login-Seite, Preise, Demo, `/ki-verbinden` und `/datenschutz` in Handygrösse, OAuth-Metadaten, 401 ohne Anmeldung, keine Warnungen in den ersten drei Minuten.
- **Nicht geprüft:** Analyse mit dem Live-Schlüssel, Login mit echtem Konto, echtes Claude-Konto, echte Handys und echte Trainerskizzen. Vince hat den Livegang für alle Team-Tarife trotzdem freigegeben.
- **Betrieb:** Das Gemini-Guthaben ist vorausbezahlt und von der normalen Cloud-Abrechnung getrennt. Ist es leer, fällt der Import für alle Teams aus.
- **Aufgefallen, offen:** Einmal erfand die KI einen Laufweg, ohne ihn als unsicher zu markieren. Bei einer Ecke von links verdeckte die Werkzeugleiste im Editor den Spielfeldrand.

## «An Spieler senden» im Editor · 29.12.2026

- **Auftrag:** Plan am 29.12.2026 von Vince freigegeben.
- **Live seit 29.12.2026:** PR #53 (`4cb9744`), siehe Abschnitt oben.
- **Anlass:** Nach der Einrichtung entstand ein Spielerlink nur über einen Spieltag. Im Adminbereich hatten 6 von 8 Trainern einen Standard, 3 je einen Link geteilt.
- **Umgesetzt**, nur im Frontend: `SendToPlayersDialog.tsx` ersetzt «Für Spieler veröffentlichen». Ein unbefristeter Teamlink ohne Spieltag wird wiederverwendet (`lib/teamLinks.ts`), auch in der Einrichtung. Der Einladungsblock der Einrichtung steht neu in `components/InviteCard.tsx`.
- **Regression** mit erfundenen Daten: `artifacts/setpiece/tests/send-to-players.test.mjs` bei 390 und 1280 Pixeln.
- **Am Handy bestätigt:** Vince hat das Senden am 29.12.2026 live auf seinem Handy ausprobiert, das Modell ist nicht festgehalten.
- **Nicht geprüft:** weitere Handys und Safari.

## Livestand geprüft · 29.12.2026, vormittags

- **Live:** PR #47 bis #51 sind auf setpiece.performiq.ch. Die ausgelieferte Startseite trägt das Datum 28.12.2026, 10:46 Uhr.
- **Belegt** am 29.12.2026 ab 11:05 Uhr, nur lesend im Browser: Health 200, `?lang=fr` auf Französisch, Editor mit `expectedVersion` (#48), JSON-Fehlerantwort der API (#49), 61 Vorlagen mit «Kurze Ecke mit Doppelpass» (#50). Zwölf Programmdateien sind gleich lang wie im Build von `9ff41cb`, ihre Kennungen weichen ab.
- **Revision:** `setpiece-production-main-9ff41cb`, erstellt am 28.12.2026 um 10:51 Uhr, 100 % des Traffics. Rückweg: `setpiece-production-main-ed1645d`. Damit war #47 schon vorher live.
- **Fristen Gratistarif:** Der Release kam vor dem 1.1.2027, die Daten in `planFeatures.ts` bleiben.
- **Tarifwechsel abgenommen** in der Testumgebung mit Stripe-Testmodus, fiktivem Konto und Revision `setpiece-staging-abnahme-9ff41cb` (0 % Traffic):
  - Die offene Solo-Kasse läuft ab, sobald eine Team-Kasse startet. Ein zweiter Start öffnet dieselbe Team-Kasse.
  - Nach Zahlung mit Testkarte gilt «Team». Ein weiterer Checkout ergibt 409, es bleibt bei einem Abo. Nach der Kündigung gilt der Gratistarif.
  - Die Testereignisse wurden lokal signiert eingespielt, im Stripe-Testkonto ist kein Webhook registriert. Die Checkouts liefen über die API, nicht über die Oberfläche.
- **Kundenportal live geprüft:** lädt und führt zurück zu den Einstellungen, mit einem Team ohne laufendes Abo.
- **Stripe-Produkt «Team»:** Beschreibung am 29.12.2026 an die Preisliste angepasst.
- **Nicht geprüft:** automatische Webhook-Zustellung im Testmodus, Kündigung durch Kunden im Portal, abgelehnte Karten, 3-D-Secure und Live-Zahlungen.
- **Stripe-Testprodukte im Live-Konto:** Zwei Produkte «SETPIECE migration test …» trugen dieselbe `tierId` wie Solo Coach und Team. Am 29.12.2026 ohne Abos archiviert, `/api/pricing` liefert danach weiter die Preise von Solo Coach und Team. `billing.ts` und `pricing.ts` erwarten je Tarif nur ein aktives Produkt.
- **Offen:** Ein Konto mit unbestätigter E-Mail-Adresse mit `SETPIECE_COMPLIMENTARY_SOLO_EMAILS` abgleichen.

## Die übrigen 32 Befunde aus dem App-Review · 25.12.2026

- **Auftrag:** Alle 32 mittleren und kleinen Befunde mit Tests beheben, auf einem eigenen Zweig. Merge und Deployment sind nicht freigegeben.
- **Umgesetzt** auf `claude/review-rest-179819951220850`, ohne Änderung am Datenbankschema:
  - **Einrichten:** Neuladen und zweimal Enter legen kein zweites Team mehr an. Ein Gratisteam pro Trainer; bestehende Teams bleiben, und Teams, denen jemand nicht mehr angehört, zählen nicht. Ein voller Kader wird dem Spieler erklärt.
  - **Spieler:** Eine kurze Störung bietet «Erneut versuchen» an. Nach einer Korrektur lädt das Quiz die neue Aufgabe. Ein neues Symbol auf dem Startbildschirm öffnet den Spielerlink. Der Link braucht für jede Zahl Standards gleich viele Abfragen.
  - **Spieltag:** Die Detailmappe druckt die freigegebene Fassung. Vorschläge erscheinen sofort, doppeltes Tippen legt nichts doppelt an, nach dem Löschen eines Spieltags stehen seine Standards nicht mehr auf «Am Spieltag».
  - **Editor und Kader:** «Rückgängig» nimmt einzelne Eingaben zurück. Geleerte Felder werden geleert. Kopien behalten ihre Videoszenen. Rollen, Spielerauswahl und Tippfrage gehen mit der Tastatur.
  - **Server und Tarife:** Der Server übersteht abgebrochene Datenbankverbindungen. Tariflimits halten auch bei gleichzeitigen Anfragen. Mails gehen vor der Antwort hinaus. Die Preisliste nennt nur, was es gibt.
  - **CI:** Datenbanktests, Pilotablauf und Browsertests laufen bei jedem Pull Request.
- **Mitbehoben:** Seit PR #48 passte sich das Spielfeld beim zweiten Öffnen desselben Standards nicht mehr an den Bildschirm an und war am Handy abgeschnitten. Das war nur auf `main`, nie veröffentlicht.
- **Geprüft** mit erfundenen Daten: Typprüfung und Build, 262 Tests ohne Datenbank, 51 gegen lokales PostgreSQL 16, Pilotdurchlauf und 71 Browsertests, diese dreimal hintereinander. Auf GitHub sind alle drei Prüfungen für `af00637` grün: Linux, Windows sowie Datenbank und Browser (Lauf 51806376742).
- **Unabhängig geprüft** auf Stand `62f359b`: freigegeben mit zehn Punkten. Neun sind auf `af00637` behoben, der zehnte steht unten als Hinweis zu Gratis-Solo. In 39 Gegenproben wurde bei 35 entfernten Korrekturen ein Test rot; für die vier anderen gibt es jetzt wirksame Tests. `af00637` selbst ist durch Tests und Gegenproben belegt, aber nicht nochmals unabhängig gelesen.
- **Nicht geprüft:** echte Handys, Safari, Bildschirmtastatur, Vorleseprogramme, echter Mailversand, eine echte KI-Verbindung und Stripe.
- **Nach dem Deployment ändert sich für bestehende Konten:**
  - Gratis-Solo über `SETPIECE_COMPLIMENTARY_SOLO_EMAILS` gilt erst mit bestätigter E-Mail-Adresse. Wer sie nicht bestätigt hat, fällt bis dahin auf den Gratistarif. Vorher unter Admin → Benutzer nachsehen. Auch «Passwort vergessen» und die Google-Anmeldung bestätigen die Adresse.
  - Ein neues Passwort trennt verbundene KI-Assistenten, sie müssen neu verbunden werden.
  - Symbole, die schon auf einem Startbildschirm liegen, öffnen weiter die Startseite.
- **Live:** PR #49 (`5c1b5b4`), siehe Livestand vom 29.12.2026.
- **Entscheid Vince:** Ein zweites Team lässt sich in der App weder auswählen noch löschen, Preise und Einstellungen verwenden immer das erste. Mehrere Teams, Zugang für Co-Trainer und Änderungsprotokoll sind darum aus dem Team-Tarif gestrichen, bis es sie gibt. KI-Import und MCP gehören zum Team-Tarif, stehen aber nicht auf der Preisliste.
- **Bekannt, nicht geändert:** Ein Standard, der von früher auf «Am Spieltag» steht, bleibt so; einmal in einen Spieltag aufnehmen und wieder entfernen stellt ihn zurück. Bei 28 Speicherknöpfen kann ein sehr schneller zweiter Klick zweimal speichern. Scheitert das Speichern in der Kaderliste, fehlt eine Meldung.

## Zehn schwere Fehler aus dem App-Review · 25.12.2026

- **Auftrag:** Review der ganzen App auf Stand `ed1645d` mit 42 Befunden. Freigegeben war zuerst die Korrektur der zehn schweren mit Tests, danach der Merge.
- **Gemergt am 25.12.2026:** PR #48 (`2ec192e`). Live, siehe Livestand vom 29.12.2026.
- **Umgesetzt** auf `claude/cool-wozniak-hy4383`, ohne Änderung am Datenbankschema: Zeichnungen gehen beim Speichern, beim Verlassen, bei abgelaufener Anmeldung und auf zwei Geräten nicht mehr verloren (`artifacts/setpiece/src/lib/boardSync.ts`, `expectedVersion` in der API). Sitzungen verlängern sich bei Nutzung. Rollenliste auf Touch bedienbar. Nach einem Release lädt die App einmal neu. Ersatzspieler löschbar. Spielerlinks sichtbar und widerrufbar. Tarifwechsel bei offenem Checkout. Höchstens 600 Schreibzugriffe je Spielerlink in 15 Minuten.
- **Mitbehoben:** Ein Resultat auf der Teamseite konnte die Zeichnung mit einem bis zu fünf Minuten alten Stand überschreiben.
- **Geprüft** mit erfundenen Daten: CI-Tests, Datenbanktests und Pilotdurchlauf gegen lokales PostgreSQL, Browsertests bei 390, 820 und 1280 Pixeln. Am gebauten Server: Links, Schreiblimit, zwei Geräte, verlorene Antwort, abgelaufene Anmeldung, zweite Person im selben Browser, Neuladen, Schliessen des Tabs und Wechsel in eine andere App. Dazu unabhängige Prüfungen von Server und Editor. Der Test zum Fotoimport ist unter hoher Last manchmal rot, allein grün: In `AiDraftImport.tsx` läuft der Fokus auf «Entwurf prüfen» manchmal vor dem Bildaufbau. Mit den 32 Befunden behoben.
- **Nicht geprüft:** Stripe-Testmodus, echte Handys, Bildschirmtastatur und Safari.
- **Bekannt:** Die Einstellungen führen auch bei offener Zahlung ins Kundenportal. Das Schreiblimit zählt je Serverprozess. Wer am iPhone den Tab innert zwei Sekunden nach dem letzten Strich oder während eines Speicherns schliesst, kann diesen Strich verlieren: Safari meldet das Schliessen nicht zuverlässig ([WebKit 199854](https://bugs.webkit.org/show_bug.cgi?id=199854)). Meldet sich in einem zweiten Tab jemand anders an, schreibt ein offener Editor wie bisher unter dem neuen Konto weiter, ausser ein Speichern ist vorher gescheitert.

## Gratistarif: Quiz für einen Standard · 22.12.2026

- **Entscheid (Vince):** Quiz gratis für einen Standard. Weitere Quiz, Wechselvorschau und PDF-Export gehören zu Solo Coach. Rückmeldungen bleiben im Gratistarif sichtbar.
- **Umgesetzt** auf `feature/solo-funktionen`: Regel und Fristen in `artifacts/api-server/src/lib/planFeatures.ts`. Gratis ist das Quiz des ältesten freigegebenen Standards. Teams von vor dem 1.1.2027 behalten alles bis 31.1.2027.
- **Grenze:** Quiz und Wechselvorschau sperrt der Server. PDFs entstehen im Browser, dort sperrt nur die Oberfläche.
- **Live:** PR #47 (`ed1645d`), siehe Livestand vom 29.12.2026.

## Gratistarif auf 15 / 3 / 2 / 3 · 22.12.2026

- **Entscheid (Vince):** Die App gilt mit den tieferen Zahlen der Preisseite, damit Trainer auf Solo Coach wechseln.
- **Umgesetzt** auf `fix/gratis-limits`: 15 Spieler, 3 Standards, 2 Spieltage, 3 aktive Links. Einzige Quelle ist `artifacts/api-server/src/lib/entitlements.ts`. Geprüft wird nur beim Anlegen, bestehende Inhalte bleiben.
- **Live seit 22.12.2026:** PR #46 (`87771c6`), Revision `setpiece-production-main-87771c6`, 100 %. Rückweg: `setpiece-production-main-13d4781`.

## Admin: Trichter und Team-Übersicht · 22.12.2026

- **Umgesetzt** auf `feature/admin-trichter-teams`: Weg neuer Trainer, Tab «Teams», Tab «Protokoll», Benutzerliste nach Anmeldedatum, Kennzahlen ohne eigene Konten und Testkonten. Details in [ADMIN](ADMIN.md). Keine Änderung am Datenbankschema.
- **Geprüft** mit erfundenen Daten: Abfragen gegen PostgreSQL im Arbeitsspeicher (PGlite) mit dem Schema aus dem Repository, Ansicht in Edge bei 390 und 1280 Pixeln, Regressionen in `artifacts/api-server/tests/platform-admin.test.mjs`.
- **Live seit 22.12.2026:** PR #45 (`13d4781`), Revision `setpiece-production-main-13d4781`, Ansicht mit echten Zahlen von Vince bestätigt. Rückweg: `setpiece-production-main-16f950b`. Optional `PLATFORM_INTERNAL_EMAILS` setzen.

## Abnahme von Quiz und Spieltag in der Testumgebung · 22.12.2026

- **Geprüft** mit Hauptstand `1b1f86d`, erfundenem Team und echter Testdatenbank: Quiz falsch und richtig mit Traineransicht, zwei Auswechslungen mit Ersatzspieler und Notiz, Drucken mit und ohne QR-Code, Limits für Spieler, Spieltage und Links. Keine Warnungen im Serverprotokoll.
- **Behoben** auf `fix/quiz-scroll`: Nach «Nächste Frage» blieb die Seite unten stehen, am Handy lag die neue Frage ausserhalb des Bilds. Regression in `artifacts/setpiece/tests/quiz-scroll.test.mjs` (Edge, 360 und 390 Pixel).
- **Nicht geprüft:** echte Handys, Safari und das Scannen des QR-Codes.
- **Live seit 22.12.2026:** PR #42, #43 und #44, Hauptstand `16f950b`, Cloud-Run-Revision `setpiece-production-main-16f950b` mit 100 Prozent des Traffics. Öffentliche Seiten geprüft, Quizseite mit simulierter API. Rückweg: `setpiece-production-demo-968ac4e`.

## Spieltag, Auswechslung und Planlimits · 22.12.2026

- **Umgesetzt:** Die Spieltag-Checkliste zählt Standards mit Status `active_matchday` als bereit. Drucken verwendet den gültigen Spielerlink des Spieltags wieder. Ist kein Link möglich, entsteht das PDF ohne QR-Code und mit Meldung. Abgelaufene und widerrufene Links zählen nicht mehr zum Planlimit; die Limits selbst sind unverändert. In der Ghost-Ansicht wird jede Auswechslung einzeln gespeichert, Ersatzspieler und Notizen bleiben erhalten. Beim Anlegen von Spieltagen und Spielern erscheint das Planlimit im Formular. Keine Änderung am Datenbankschema.
- **Prüfung** mit fiktiven Daten: API- und Logikregressionen in `scripts/tests`, Browserabläufe in `artifacts/setpiece/tests/matchday-flows.test.mjs` mit lokal beantworteten API-Aufrufen (Edge, 390 und 1280 Pixel). Kein Test gegen eine echte Datenbank.
- **Offen:** Merge, Deployment und Abnahme in der Produktion.

## Spielerquiz mit Auswahlfrage · 21.12.2026

- **Umgesetzt** auf `feature/quiz-auswahlfragen`. Alle Quiztexte sind auf Deutsch. Bei Abläufen mit mehreren Phasen wählt der Spieler, in welcher Phase sein erster Laufweg beginnt. Lässt die Zeichnung das offen, fragt das Quiz nach der eigenen Rolle. Beides stammt aus den Eingaben des Trainers. Hat ein Standard nur einen Rollennamen und keinen eindeutigen Laufweg, entfällt die Auswahlfrage.
- **Auswertung** auf dem Server. Der Spielerlink erhält Fragen und Auswahl ohne Lösung. Bestanden ist das Quiz, wenn alle Antworten stimmen. Das galt mit bis zu drei Fragen schon bisher. Mit vier Fragen hätte die alte 70-Prozent-Regel eine falsche Antwort oder ein «Nein» als bestanden gemeldet.
- **Bestehende Abgaben** behalten Status und Inhaltsversion. Keine Änderung am Datenbankschema.
- **Prüfung** mit fiktiven Daten: Typprüfung, Regressionen und Produktionsbuild lokal. Quizablauf im gebauten Frontend bei 390 px mit falscher und richtiger Antwort, API lokal nachgebildet. Gemergt mit PR #42. Deployment und Abnahme mit echter Datenbank stehen aus.

## Mitmach-Demo und neue Beispielvariante · 21.12.2026

- **Umgesetzt** im Branch `feature/demo-variante`: Startseite und Demo zeigen zuerst «Kurze Ecke · Flanke von der Kante». Auf der Startseite läuft sie als animierte Tafel. In der Demo verschieben Besucher Spieler, spielen die Phasen ab, lösen als Spieler das Quiz und sehen ihre Antwort in der Traineransicht. Alles bleibt im Arbeitsspeicher des Browsers, «Zurücksetzen» stellt das Beispiel wieder her. Keine Änderungen an API oder Datenbankschema.
- **Mitbehoben:** Die Spieleransicht stürzte ab, wenn ihr Spielfeld kurz ausgeblendet war (Breite 0).
- **Lokal geprüft:** Typprüfung, Tests, Produktionsbuild und der ganze Klickweg in Edge bei 360, 390 und 1440 Pixeln. Touch ist emuliert, echte Handys sind nicht geprüft.
- **Live seit 21.12.2026:** PR #41 gemergt (`968ac4e`), Cloud-Run-Revision `setpiece-production-demo-968ac4e` mit 100 Prozent des Traffics. Klickweg auf der Produktionsdomain in Edge bei 390 und 1440 Pixeln geprüft. Rückweg: `setpiece-production-editor-9beeef9`.
- **Bekannt:** Während der Wiedergabe lassen sich Marker nicht verschieben. Wer mitten in einem Laufweg pausiert und zieht, sieht den Marker springen.

## Editor nach dem Bedienungstest · 19.12.2026

- **Umgesetzt** sind die acht Korrekturen für Phasenwechsel, Zeichnen nach der Wiedergabe, kurze Magnetgesten, Radierer bei Zoom, Laufzuordnung, gespiegelte Einwürfe, Querformat und neue Phasen. Desktop erhält dauerhaft erreichbares Rückgängig und Wiederholen sowie deutsche Beschriftungen. Keine Änderungen am Datenbankschema.
- **Prüfung** mit fiktiven Teams und lokal beantworteten API-Aufrufen. Die Browserregression in `artifacts/setpiece/tests/editor-touch-ux.test.mjs` deckt die Abläufe bei 390, 820 und 1366 Pixeln sowie das Handy-Querformat ab. Touch ist emuliert. Physische Vibration und Bildrate auf realen Geräten sind damit nicht belegt.
- **Auslieferung** über GitHub und Google Cloud Run in Zürich. Vor diesem Update bedient `setpiece-production-video-79695d5` die Produktionsdomain. Merge, Cloud Build und Abnahme der neuen Revision separat belegen.

## Einwurf-Editor · 14.12.2026

[PR #38](https://github.com/PerformIQ-GmbH/setpiece/pull/38) enthält die Einwurfzone, Variantenminiaturen und direkte Zeichenwerkzeuge. Auf Desktop liegen Werkzeuge und Rollen neben dem Spielfeld. Die Vorschau öffnet den vollständigen Ablauf. Die Kamera verwendet die bestehenden Feldkoordinaten.

Der Magnet hält das Ziel beim Zeichnen und Verschieben eines Pfeilendes stabil. Die Browserprüfung verwendet fiktive Daten und Touch-Emulation. Geprüft werden Ball- und Spielerbindungen, Rückgängig, der optionale Einzelimpuls und die Bedienung ohne Vibrations-API. Der Editor-Latenztest prüft Pfeil und Endgriff im selben Zeigerereignis. Die Prüfung der physischen Vibrationsstärke ist offen.

PR #38 ist gemergt. Die erste Veröffentlichung des Einwurf-Editors erfolgte am 15.12.2026 auf Google Cloud Run mit der Revision `setpiece-production-editor-7304668`. Ältere Angaben zum Hosting beschreiben den damaligen Stand.

## Migration zu Google Cloud

**03.12.2026. Die abgeschottete Google-Cloud-Testumgebung läuft in Zürich.** Vince hat bis CHF 50 pro Monat für dieses Projekt freigegeben. Der projektbezogene Budgetalarm ist aktiv. Details zur Konfiguration und zu den Kosten stehen im [Migrationsablauf](GOOGLE-CLOUD.md).

- **Implementiert:** Container, direkte Resend-/Stripe-Konfiguration und Entwürfe für Datenschutz, AGB, Impressum und Pilotvereinbarung im Migrationsbranch.
- **Deployed:** Cloud Run `setpiece-staging-00001-gqb`, Cloud SQL PostgreSQL 16 in `europe-west6`, eigene Runtime-Identität und Datenbankrolle mit Zugriff auf die synthetische Testdatenbank. [Cloud-Build-Beleg](https://console.cloud.google.com/cloud-build/builds;region=europe-west6/93be318b-5bde-47c9-92d7-9d08c59d897b?project=783246437077).
- **In der Cloud geprüft:** Anonyme Anfrage 403, authentifizierter Health- und Datenbanklesetest erfolgreich. Datenschutz, AGB und Impressum bei 390 und 1366 px geprüft. Der fiktive Pilotablauf bestand von Registrierung, Teamtrennung und Rollenzuweisung über Spielerlink und Quiz bis zur Trainer-Rückmeldung, Widerruf und Logout. Der bezahlte Checkout war im Test gesperrt.
- **Restore-Probe bestanden:** 27 Tabellen und 19 fiktive Datensätze in einer getrennten Datenbank wiederhergestellt. Zeilen, Indizes und Constraints geprüft. Google-Zertifikat und Zertifikatszuordnung vorbereitet. Der Bestätigungs-CNAME ist auf allen drei Hosttech-Nameservern bestätigt. Der Produktions-A-Record zeigt weiterhin auf Replit.
- **Schreibpause in Cloud Run geprüft:** Testrevision `setpiece-staging-00002-bad` mit 0 Prozent des regulären Traffics. Health 200, Stripe-Webhook und OAuth-Tokenpfad 503, normale Testrevision weiterhin 200. Die Schreibpause ist in der Replit-Produktion nicht aktiv.
- **Integrationen in Cloud Run geprüft:** Testrevision `setpiece-staging-00004-wew` hat 0 Prozent des regulären Traffics. Resend listet Bestätigungs- und Passwortreset-Mail an seinen Testempfänger als simuliert zugestellt. Bestätigungslink, Reset und Login mit fiktivem Konto geprüft. SETPIECE hat einen Sandbox-Checkout und eine Portal-Sitzung erstellt. Ein per Stripe-API angelegtes Testabo und seine Kündigung wurden als echte Sandbox-Ereignisse mit lokal signierter Wiederholung eingespielt und haben den Tarif korrekt aktiviert und zurückgestuft. Ungültige Signaturen liefern 400. Die Testzugänge liegen im Secret Manager. Der Live-Webhook bleibt auf der kanonischen Domain.
- **Produktionsumgebung am 04.12.2026 geprüft:** Google-Zertifikat aktiv. Cloud SQL in Zürich mit Zürcher Backups und Wiederherstellung auf einen Zeitpunkt läuft. Die private Cloud-Run-Revision `setpiece-production-00002-j5k` verwendet die getrennte Runtime-Identität und referenziert die Produktions-Secrets für Datenbank, Resend und Stripe. Authentifizierter Healthcheck 200, Vorlagen im Wartungsmodus 503, anonymer Zugriff 403. Der eingeschränkte Stripe-Schlüssel kann beide aktiven Live-Preise in CHF sowie die benötigten Leseendpunkte abrufen. Der bestehende Webhook wurde nicht geändert.
- **Replit-Produktionsrestore am 04.12.2026 geprüft:** Freigegebener, konsistenter Nur-Lese-Export mit PostgreSQL 16.16 im Custom-Format. In der separaten Datenbank `setpiece_restore_20261204` in Zürich atomar und ohne Quellrollen wiederhergestellt. 27 Anwendungstabellen und Stripe-Schema vorhanden. Anzahl von Konten, Teams, Spielern, Quizabgaben und Stripe-Preisen stimmt zwischen Quelle und Restore überein. Die App-Rolle hat keinen Zugriff auf die Restore-Kopie. Archiv-SHA-256: `4ba2b76c63389838ef00cc35e8f973a0d29bddc2fcb3e7a6551a6ff4d7d88d6e`.
- **Vor der Umschaltung offen:** Abschliessender Export während der Schreibpause, Restore in die Betriebsdatenbank, Prüfung der Betriebsangaben und Freigabe der Rechtstexte. Die öffentliche App läuft weiterhin bei Replit.

**Stand 02.12.2026. SETPIECE ist mit 55 Vorlagen live. Der KI-Import und Remote-MCP sind lokal umgesetzt.**

## November-Standards live

[PR #31](https://github.com/PerformIQ-GmbH/setpiece/pull/31) ist als `f700668f293347fdc5891c1f31c2e11d7d986f36` gemergt. [Linux- und Windows-CI](https://github.com/PerformIQ-GmbH/setpiece/actions/runs/46759000004) bestanden. Replit veröffentlichte `f9a7fbc` mit identischem Dateibaum `6cedcf10c0d4e813b85f0d44a7650664472f17c1`.

Vor den Datenbankschritten wurde ein verschlüsseltes Produktionsbackup ausserhalb des Arbeitsrepo im Replit-Konto erstellt und mit PostgreSQL 16.10 isoliert wiederhergestellt. Für den portablen Restore wurden ausschliesslich die anbieterspezifischen `pg_attver`-Attribute ausgefiltert. Die Zeilenzahlen der Kernobjekte stimmten überein. Die ausstehende additive Beitrittsmigration wurde an der Kopie erprobt und für Entwicklung und Produktion bestätigt.

Die 19 MP4 liefern HTTP 206 mit korrektem Typ und Länge. Nach dem Trockenlauf mit 16 geplanten Eingaben schrieb der gezielte Import 16 neue Vorlagen. Die öffentliche App lieferte beim Livecheck um **01.12.2026 23:30 Uhr Zürich** das neue Varianten-Bundle `/assets/index-CsIf9IWl.js` und Health 200. Die öffentliche API lieferte 55 Vorlagen, darunter exakt 16 aus dem Import, 19 zugeordnete MP4 und drei DEF-Vorlagen mit jeweils zwei Varianten und zehn Rollen.

## KI-Import und Remote-MCP für den Team-Tarif · 02.12.2026

Lokal umgesetzt auf `plan/ki-standardentwurf-und-mcp`. Nora verantwortete Entwurfsdienst, Bildverarbeitung und Zugriffsregeln. Mia baute Foto-/Texteinstieg, Vorschau und Variantenabgleich. Leo prüfte die Datenbank- und Spielerpfade unabhängig. Alex integrierte Remote-MCP und die teambezogene Freigabe in den Einstellungen.

Trainer können eine offensive oder defensive Ecke aus einer einzelnen Skizze oder einem Text übernehmen. Der Import zeichnet Rollen, Gegner, Ball und bis zu drei Phasen im bestehenden Editor. Kameraausschnitt, Korrekturen und gewählte Vorschläge sind vor dem Speichern prüfbar. Ein erneuter Aufruf mit derselben UUID erzeugt keinen zweiten Entwurf. Beim Variantenimport bleiben bestehende Veröffentlichungen bis zur nächsten Freigabe bestehen. MCP bietet die kuratierte Bibliothek und private Entwürfe im gewählten Team an. Der Head Coach kann die Verbindung für das Team aktivieren oder widerrufen.

Die Abnahme auf isoliertem PostgreSQL und in Edge umfasste Rechte, Fremdteam, Downgrade, Widerruf, mehrere gleichzeitige Anfragen, Kontingent, atomare Speicherung, Spieleransicht und OAuth mit PKCE. 218 Tests bestanden, drei bestehende bedingte Tests wurden übersprungen. Foto-/Textvorschau, Variantenübergabe und MCP-Einstellungen wurden bei 390 und 1280 px mit fiktiver API geprüft. Produktionsbuild und lokaler Start mit Einstellungsseite und MCP-Discovery waren erfolgreich. Der Bildanbieter war in den Tests simuliert. Die Qualitätsprobe mit 30 Skizzen, der Vergleich in vier Teams und die Verbindung mit je einem echten Claude- und ChatGPT-Workspace stehen aus. Merge, Deployment und Live-Abnahme stehen aus. [Pilotbetrieb](DEPLOYMENT.md#ki-import-und-mcp-im-team-tarif)

## 13 Spielszenen und Vorlagen vom 01.12.2026

Der Vorlagenimport enthält neun Eckball- und vier Freistossvorlagen mit Rollen, gegnerischer Staffelung, Lauf- und Ballwegen, Ausweichlösung und Trainingsrückmeldung. Sichtbare Aktionen und modellierte Zwischenkontakte sind in den Vorlagentexten gekennzeichnet. Die 13 geschnittenen MP4 liegen lokal im Szenenordner unter `2611-Tore-Standard/Schnitte`.

`schnittliste.json` ordnet lokale Dateien, Vorlagen und Inhalts-Hashes zu. Nach Ablage der MP4 unter den angegebenen `storagePath`-Werten kann der bestehende Vorlagenimport die Videoreferenzen über `SETPIECE_2611_MEDIA_BASE_URL` anlegen. Die Variable erwartet die HTTPS-Basis des Speichers mit abschliessendem Schrägstrich. Alle MP4 wurden vollständig decodiert. Die Vorschau wurde in Edge bei 1366 und 390 px geprüft, inklusive Wiedergabe jedes Clips. Der Produktionsbuild war erfolgreich. 196 Tests bestanden, drei waren unter den lokalen Bedingungen übersprungen. Der Import wurde mit einer simulierten Datenbank geprüft.

## Eckball-Defensive vom 01.12.2026

Drei lokale Katalogvorlagen mit insgesamt sechs Taktikvarianten. Atlético spielt im Trainingsmodell mit neun Mannzuordnungen und einem Raumspieler. PSG staffelt Zonen und Mannzuordnungen mit zwei getrennten Rückraumaufgaben. Paris FC staffelt die beiden Flügelverteidiger und weist die dritte Anspielstation ausdrücklich zu. Jede Vorlage enthält eigene Rollenaufträge für die direkte und die kurze Ecke. Die Detailansicht zeigt die Nummern der zehn eigenen Rollen und die A-Nummern der Angreifer.

Die sechs geschnittenen MP4 und die lokale `DEF-Vorlagen.html` liegen unter `Schnitte` im DEF-Szenenordner. `schnittliste.json` enthält die Quellzeiten und die gehashten Speicherpfade. `SETPIECE_2611_DEF_MEDIA_BASE_URL` bindet die Dateien nach der Ablage unter den angegebenen `storagePath`-Werten über den bestehenden Import ein. Die HTTPS-Basis endet mit einem Schrägstrich. Die Clip-Zuordnung bleibt unabhängig vom früheren Standardtore-Paket. Alle sechs MP4 wurden vollständig decodiert. Die Vorschau und der Variantenwechsel in der lokalen App wurden in Edge bei 1366 und 390 px geprüft. Der Build und 197 Tests liefen erfolgreich.

## Direktes Pfeil-Feedback im Editor 30.11.2026

Die Korrektur liegt auf `fix/editor-arrow-latency`. GitHub dokumentiert den Merge und die Checks. Die Replit-Veröffentlichung erfolgt separat. Zeichenvorschau und Endpunktgriff aktualisieren den Pfeil im Zeigerereignis direkt auf der Konva-Ebene. Beim Nachziehen speichert der Editor die Geometrie beim Loslassen und zeigt das Einrasten während der Bewegung. Der Browser-Regressionscheck prüft die neue Pfeilposition vor dem nächsten Animationsframe. Einrasten, Neuzuordnung und Verschieben gebundener Marker in Edge mit Maus bei 1440 px und emuliertem Touch bei 390 px geprüft.

Produktionsbuild erfolgreich, 195 Standardtests bestanden und drei bedingt übersprungen. Der getrennte Browser-Regressionscheck nutzt den fiktiven Editor unter `tests/editor-audit.html` auf einem laufenden Vite-Server. Ausführung mit `node --test artifacts/setpiece/tests/editor-arrow-latency.test.mjs`. Für einen abweichenden Port `SETPIECE_EDITOR_TEST_URL` setzen.

## Spielerbeitritt, Pfeilbindung, A4-Druck und Spieleransicht 30.11.2026

Umgesetzt auf `improve/player-workflow`. [PR #29](https://github.com/PerformIQ-GmbH/setpiece/pull/29) dokumentiert Merge und Linux-/Windows-Checks. Die Replit-Veröffentlichung erfolgt separat nach Sicherung, Wiederherstellungsprobe und Datenbankmigration.

- **Nora · Spielerbeitritt:** Der Einladungslink erkennt neue Einträge im selben Browser wieder. Parallele Anfragen und Wiederholungen verbrauchen die Einladung einmal. Bei gleichnamigen Altprofilen, gelöschten Cookies oder einem anderen Browser folgt ein Hinweis an den Spieler, den Trainer zu kontaktieren. Bestehende Profile und Zuweisungen wurden beibehalten. Leo prüfte den Ablauf unabhängig. Isolierte PostgreSQL-Abnahme mit zwölf parallelen Anfragen und Browser-Abnahme bei 390 px einschliesslich Tab-Schliessen und Tokenwechsel erfolgreich.
- **Leo · Editor:** Pfeilstart und -ende können an Ball oder Spieler einrasten. Ein türkiser Ring zeigt die Bindung beim Zeichnen und beim Nachziehen eines Endpunkts. Verschobene Marker nehmen gebundene Endpunkte in der aktiven Phase mit. Geprüft in Edge bei 1440 px mit Maus und 390 px mit emuliertem Touch.
- **Alex · A4-Druck:** Kompaktere Marker und Nummern, separate Rollenliste mit Spielern und Ersatz. «Drucken» im Editor, auf Smartphones über «Weitere Editoraktionen». Beide PDF-Downloads bei 390 und 1366 px geprüft und als A4 gerendert.
- **Mia · Spieleransicht:** Aufgaben nach erforderlich und optional gruppiert, Rollen vorne, verständliche Status und klarere Quizaktion. Vorher-nachher-Ansichten beruhen auf denselben fiktiven Daten. Mobile und Desktop-Browserabnahme bei 320, 390 und 1280 px.

- **Nachtrag zum Druck:** Gerade und gebogene Pfeile werden als Vektorpfade in Standard-PDF, Garderobenaushang (A4/A3) und Detailmappe gezeichnet. Die schlanke Linie und die kleine Spitze verwenden deckende Druckfarben. Laufwege bleiben gestrichelt. Alle vier PDF-Optionen mit fiktiven Daten im Browser geprüft, Ergebnisse gerendert und die PDF-Vektorbefehle verifiziert.

Gesamtprüfung auf Node 24 mit pnpm 11.25.0 erfolgreich. Produktionsbuild inklusive Typecheck, 195 Tests bestanden und drei bedingt übersprungen. Physische Mobilgeräte und ein Papierausdruck wurden nicht getestet.

Vor dem App-Rollout die additive Migration [20261130_player_join_key.sql](../lib/db/migrations/20261130_player_join_key.sql) in der Zielumgebung anwenden. Produktive Altdubletten wurden nicht bereinigt.

## Release 27.11.2026 (gemergt und auf Replit veröffentlicht)

- **PR #20, Admin-Bereich:** `/admin` für Plattform-Admins (bestätigte E-Mail in `PLATFORM_ADMIN_EMAILS`, serverseitig geprüft). Kennzahlen zu Benutzern, Teams nach Tarif, Spielern, Standards und Quiz, Benutzersuche, Gratiszugänge mit Protokoll. Details in [ADMIN](ADMIN.md). Im Browser mit angemeldetem Admin bestätigt (4 Benutzer, 5 Teams).
- **PR #21, Vorlagen:** 10 neue Vorlagen aus Trainings- und Spielclips (Ecken gegen Mann- und Mischdeckung, kurze Ecke mit Antäuschung, Eckabwehr, Freistoss mit zwei Spielern am Ball, zwei Eckvarianten, zwei Anstösse), Hinweistexte bei 7 bestehenden und korrigierte Mauerabstände bei 4 Freistössen. Quellen und Zeitstempel in [CLIP-VORLAGEN](library/CLIP-VORLAGEN.md). Die Zeichnungen sind aus Fernsehbildern abgeleitet, nicht vermessen; sechs davon wurden nur über Tests geprüft, nicht im echten Editor.
- **PR #22, Anstoss:** eigene Kategorie `kickoff` (nur Angriff, ganzes Spielfeld).
- **Datenbank:** Die additiven Migrationen `20261127_complimentary_access.sql` und `20261127_kickoff_category.sql` liefen über den Replit-Publish in die Produktion (Replit zeigte das SQL vorher: Enumwert, zwei Tabellen, Fremdschlüssel, kein Drop). Backup: Point-in-time-Recovery der Produktionsdatenbank (7 Tage, aktiv); kein eigener Dump. Das Bibliotheksskript synchronisierte danach die Vorlagen: 39 Vorlagen in der Live-API, davon 2 in `kickoff`; 4 Benutzer und 5 Teams unverändert.
- **Stripe live:** Verbindung im Replit-Projekt für die Umgebung Live (Konto «performIQ», `acct_1SbiuiPvV9uq8joX`). `stripe-setup` im Live-Modus (Trockenlauf, dann Schreiblauf, ohne Promo-Code): Produkte Solo Coach (CHF 8/Monat) und Team (CHF 19/Monat), verwalteter Webhook auf `/api/billing/webhook` (enabled), Schema `stripe` und Preise in der Produktion synchronisiert.
- **PR #23, Pilotmodus aus:** `SETPIECE_PILOT_ENABLED = "false"`. In der Produktion war kein Pilot-Code eingelöst (5 Plätze, 0 eingelöst). Live-Preisseite zeigt Solo Coach und Team als buchbar.
- **Geprüft öffentlich:** Health 200; Webhook ohne Signatur 400; Admin-Endpunkt ohne Login 401; Preise buchbar. **Nicht geprüft:** ein echter Kaufabschluss bis zur Freischaltung eines Teams, Wirkung eines echten Stripe-Ereignisses auf den Webhook, kein Rabattcode («Erster Monat gratis» ist nicht angelegt).
- **Betrieb offen:** Secret `PROD_DATABASE_URL` in Replit nach Abschluss löschen. Beim ersten echten Abschluss Webhook-Zustellung in Stripe und `Bezahlte Abos` im Admin-Bereich prüfen.
- Der frühere Eintrag «nicht gemergt» zu Onboarding, Vorlagenfilter und Entwürfen (PR #19) ist überholt: gemergt und mit diesem Release veröffentlicht.

## Onboarding, Vorlagenfilter und Entwürfe verwalten 26.11.2026 (implementiert und im Browser geprüft, nicht gemergt, nicht deployed)

**Onboarding neu** (`pages/Onboarding.tsx`, deutsch, mobil zuerst): 1 Team und Erfahrung, 2 Spieler, 3 Erster Standard, 4 Rollen, 5 Fertig. Der Spieler-Schritt ist freiwillig («Überspringen»). Hauptweg ist der Einladungslink mit QR-Code und Hinweis, dass sich Spieler selbst registrieren (Name, Nummer, Fuss, Grösse, Kopfball, Tempo, Vorlieben); alternativ trägt der Trainer Schlüsselspieler mit denselben Angaben selbst ein (Name genügt, Rückennummer und Grösse werden geprüft, doppelte Nummern gemeldet). Schlägt das Speichern bei einem Spieler fehl, bleiben die bereits gespeicherten markiert und werden beim zweiten Versuch nicht doppelt angelegt. Schritt 3 zeigt Vorlagenkarten mit laufender Szene, empfohlen nach Erfahrung; Schritt 4 verteilt Rollen automatisch aus den Spielerprofilen (bestehende Rollenvorschläge, nur «beste» und «gute» Treffer, niemand doppelt); Schritt 5 sagt ausdrücklich, dass der Standard ein Entwurf ist und erst nach «Für Spieler veröffentlichen» sichtbar wird. Behoben: Das alte Onboarding legte die Rollen der Vorlage ein zweites Mal an, weil die API sie beim Übernehmen schon anlegt.

**Vorlagenbibliothek:** Die Szene läuft auf der Karte (nur Clips aus der eigenen Mediathek), Vor- und Nachteile stehen direkt auf der Karte und ausführlich im Detail, mit Kennzeichnung «Recherche» oder «KI-Einschätzung» und Quellen. Neue Spalte `set_piece_templates.profile` (jsonb) für Niveau, «passt gegen», Junioren, Kopfball, Aufwand, Vor-/Nachteile, Tipp, Basis und Quellen, gefüllt für alle 29 Vorlagen aus `scripts/src/library-profiles.ts`. Filter: Art, Seite, Niveau, «Passt gegen», Mit Video, Junioren, ohne Kopfballspieler, Suche. Vorlagen ohne Einschätzung (zum Beispiel neu von einem Admin gespeichert) fallen bei Filtern auf Niveau, Gegner, Junioren und Kopfball heraus; «Ersetzen» im Editor lässt die Einschätzung unberührt.

**Playbook:** Entwürfe lassen sich archivieren, wiederherstellen und löschen (Löschen nur mit Bestätigung; Berechtigung wie bisher beim Cheftrainer, sonst verständliche Meldung). Archivierte Standards zählen beim Planlimit mit (Gratis: 5), die Meldung beim Anlegen sagt das.

**Vor dem Deployment** nach Backup die additive Migration `lib/db/migrations/20261126_template_profile.sql` anwenden (zusätzlich zu `20261125_template_library_media.sql`, falls noch nicht geschehen), dann `template-library` als Probelauf und mit `-- --apply`. Offen auf Replit: Umgebungsvariablen `MEDIA_LIBRARY_BASE_URLS` und `PLATFORM_ADMIN_EMAILS`.

Geprüft: `pnpm typecheck` grün; Tests 171, davon 169 bestanden, 0 fehlgeschlagen, 2 ohne Datenbank übersprungen (neu: Filter/Sortierung/Empfehlung, Spielerprüfung und Rollenvorschlag, Profile der Vorlagen); Production-Build; Browser (Chromium, gemockte API) bei 390 px und 1280 px: Onboarding mit und ohne Spieler, Fehlerfälle (Einladungslink, Planlimit), Playbook mit Archivieren und Löschen, Filter. Nicht geprüft: gegen echte Datenbank oder Server, echte Registrierung über den Einladungslink, Wiederaufnahme nach Neuladen (das Onboarding beginnt dann von vorn). Die Vor- und Nachteile sind Recherche oder KI-Einschätzung und keine Erfolgsgarantie.

## Gezeichnete Vorlagen und Admin-Bearbeitung 26.11.2026 (gemergt in main, Deployment nicht bestätigt)

Alle 29 Vorlagen haben jetzt eine Zeichnung (Schritte, Laufwege, Pässe, Ball, Torhüter, Gegner) aus `scripts/src/library-specs.ts`; `library-board.ts` baut daraus das Board. Beim Übernehmen einer Vorlage schreibt die API die Zeichnung auf die neuen Rollen-IDs um (vorher zeigten Läufe ins Leere) und übernimmt Beschreibung, Hinweis und Videoszenen. Die Vorschaubilder zeigen die ganze Zeichnung statt nur den ersten Schritt. Neu: Admin-Knopf «Vorlage» im Editor (`PUT …/save-as-template`, nur für `PLATFORM_ADMIN_EMAILS` mit bestätigter E-Mail, serverseitig geprüft), Details in [MEDIATHEK](MEDIATHEK.md). Das Bibliotheksskript überspringt im Editor bearbeitete Vorlagen. Keine Schemaänderung, keine neue Migration. Die Zeichnungen sind aus Artikeln und Videoszenen abgeleitet, nicht vermessen. Geprüft: Typecheck, Tests (neue für Übernehmen, Admin, Generator, Bibliotheksdaten), Browser (Vorschaubilder aller 29, Editor mit Schritten, Admin-Dialog) mit gemockter API; nicht gegen eine Datenbank.

## Videoszenen und deutsche Vorlagenbibliothek 25.11.2026 (gemergt in main, Deployment nicht bestätigt)

Branch `ccr-604afcc9-gn3fc1`, Plan [VIDEO-BIBLIOTHEK-PLAN](VIDEO-BIBLIOTHEK-PLAN.md). Trainer hängen bis zu 5 YouTube-/Vimeo-Ausschnitte mit Start/Ende an einen Standard (Editor → «Videoszenen»); Spieler sehen sie im QR-Link unter der Animation, Vorlagen mit Szenen zeigen «Szene ansehen» und geben die Szenen beim Übernehmen mit. Der Server leitet Anbieter und Video-ID selbst aus dem Link ab (nur https, nur YouTube/Vimeo). Szenen sind Referenzmaterial und gehören nicht zum eingefrorenen Spielerstand: Änderungen sind sofort im Spielerlink sichtbar.

Die 10 Vorlagen sind auf Deutsch in `scripts/src/template-library.ts` und werden per Schlüssel (`slug`) aktualisiert statt dupliziert: `pnpm --filter @workspace/scripts template-library` (Probelauf), mit `-- --apply` schreibend. Das ungenutzte `seedTemplates.ts` ist entfernt. **Vor dem Deployment** nach Backup in Entwicklung und Produktion die additive Migration `lib/db/migrations/20261125_template_library_media.sql` anwenden (sonst scheitern Standard- und Vorlagenabfragen, weil Drizzle die neuen Spalten liest), danach das Bibliotheksskript zuerst als Probelauf.

Eigene Mediathek: Clips aus Google Cloud Storage spielen direkt in der App (Start, Ende, Schleife; im Browser mit Teilabrufen geprüft). Server akzeptiert nur Links unter `MEDIA_LIBRARY_BASE_URLS`. Bucket `setpiece-mediathek` eingerichtet; 10 Clips am 26.11.2026 hochgeladen (Links in [VIDEO-SZENEN](library/VIDEO-SZENEN.md)) und an 9 Vorlagen in `template-library.ts` gehängt, noch nicht per Bibliotheksskript in die App übernommen. Ablauf in [MEDIATHEK](MEDIATHEK.md). Bibliothek seither auf 29 Vorlagen erweitert (Arsenal/Freiburg, 8 Varianten aus Total/Tactical Football Analysis inkl. Eckball-Abwehr, Einwürfe, Freistoss, 8 aus Videoszenen), Quellen in `docs/library/`.

Geprüft lokal (Node 22.23, pnpm 11.25.0): `pnpm typecheck` grün; Standardsuite 128 Tests, 126 bestanden, 0 fehlgeschlagen, 2 ohne Datenbank übersprungen (neu: Linkprüfung, Speichern/Ablehnen/Ausliefern der Szenen); Production-Build erfolgreich. Im Browser mit gemockter API geprüft: Spielerlink auf 390 px mit Szene 0:42–0:55, Editor-Dialog mit abgelehntem Fremdlink und hinzugefügter Szene. Migration und Bibliotheksskript gegen keine Datenbank ausgeführt.

## Einladungsdialog korrigiert 27.11.2026 (implementiert, nicht gemergt, nicht deployed)

Meldung (Vince, Screenshot): «Spieler einladen» sah auf Handy und Desktop schlecht aus. Ursache reproduziert: Der Dialog ist ein CSS-Grid mit automatischer Spaltenbreite; die lange Link-Zeile machte die Spalte breiter als den Dialog, sodass Titel, Text, QR-Code und Link rechts abgeschnitten wurden (sobald ein Link existiert). Korrektur: Grid-Spalte `minmax(0,1fr)` in der gemeinsamen Dialog-Komponente (gilt für alle Dialoge), Link-Zeile mit `min-w-0`, Dialog deutsch («Spieler einladen», «Link gültig», «Sperren», «Neuer Link», «n× verwendet»). Geprüft: Typprüfung und Standardsuite grün; Browser bei 390 und 1366 px mit und ohne Link: keine überlaufenden Elemente mehr.

## Touren für Spieltag, Kader und Spieler-App 25.11.2026 (implementiert, nicht gemergt, nicht deployed)

Branch `ccr-7804b1ac-m73f52`. Auftrag (Vince): auch für Spieler-App, Spieltag und Spielerliste eine geführte Tour mit Nutzen und Wow-Effekt. Die Editor-Tour ist jetzt datengesteuert (`components/editor/guidedTours.ts`, ein Overlay für alle): **Spieltag** (7 Schritte: Aufstellung, Schützen, Assistent, Drucken für Garderobe und Bank, Spieler informieren, Checkliste), **Kader** (5 Schritte: Einladen per QR/Link, Schnell nachtragen, Selbstangabe, Von Hand anlegen), **Spieler-App** Aufgabenliste (4 Schritte) und Aufgabenansicht (3 Schritte: Rolle, Gegner erkennen und Signal, Quiz). Jede Tour startet beim ersten Besuch einmal von selbst (eigener Speicherschlüssel) und lässt sich über den Knopf «Tour» neu starten (Spieltag, Kader, Spieler-App Kopfzeile). Neue Regression prüft, dass jedes Spotlight-Ziel der Touren als `data-tutorial`-Anker im UI existiert (der Fehler der alten Tour). Geprüft: Typprüfung grün, Standardsuite 139 Tests, 137 bestanden, 2 ohne Datenbank übersprungen; Browser (Chromium, fiktive Antworten): Spieltag und Kader bei 1366 und 390 px, Spieler-App bei 390 px, alle Schritte innerhalb des Fensters, keine Seitenfehler. Nicht geprüft: echtes Handy, Tablet, Bildschirmleser, Spieler-App mit echten Daten (Quiz-Seite hat keine Tour).

## Neue Editor-Tour 25.11.2026 (implementiert, nicht gemergt, nicht deployed)

Branch `ccr-7804b1ac-m73f52`. Anlass (Vince): Die Tour mit den Tooltips erschien nicht zuverlässig, war englisch und erklärte zu wenig. Befund im Code: `shouldShowTutorial()` wurde nirgends aufgerufen, die Tour startete also nie von selbst (nur über das Menü «Tutorial»); der Anker `bottombar` existierte nicht; auf dem Handy waren Werkzeugleiste und Rollen-Seitenleiste nicht sichtbar, die Karte sprang in die Mitte und verwies auf unsichtbare Elemente. Neu: 8 deutsche Schritte mit Nutzen-Zeile (Willkommen, Spielfeld, Werkzeuge, Rollen und Spieler mit Passvorschlag, Phasen und Ablauf, Varianten mit Gegnererkennung und Teamsignal, Veröffentlichen, Abschluss mit Checkliste und Konfetti); Desktop und Handy zeigen je eigene Ziele und Texte (Handy: Werkzeug- und Rollen-Knopf unten, Menü oben rechts). Startet beim ersten Besuch eines Standards einmal automatisch (neuer Speicherschlüssel `setpiece-tour-v2`: wer die alte Tour weggeklickt hat, sieht die neue einmal), danach nur über das Menü. Karte bleibt immer im Fenster und dockt bei Vollbild-Zielen gegenüber an, ein Tipp daneben beendet die Tour nicht mehr, Esc und Pfeiltasten, Fokus, 44-px-Knöpfe, reduzierte Bewegung respektiert. Keine Tour ausserhalb des Editors (Spielerliste, Spieltag, Aushang): offen.

Geprüft: Typprüfung grün; Standardsuite 137 Tests, 135 bestanden, 2 ohne Datenbank übersprungen; neue Regression für die Kartenposition. Browser (Chromium, echter Editor, fiktive API-Antworten) bei 1366 und 390 px: Auto-Start, alle 8 Schritte ohne Überlauf, Abschluss gespeichert, kein Neustart nach Abschluss, keine Seitenfehler. Nicht geprüft: echtes Handy, Tablet-Breite, Bildschirmleser.

## Fehlermeldung bei erreichter Plangrenze 25.11.2026 (implementiert, nicht gemergt, nicht deployed)

Branch `ccr-7804b1ac-m73f52-limit`. Meldung (Vince): «Blank Set Piece» reagiert nicht, Duplizieren und «Use Template» schlagen fehl. Ursache aus dem Code und dem Screenshot (5 von 5 Standards): Der Gratis-Plan erlaubt höchstens 5 Standards (`lib/entitlements.ts`); der Server antwortet mit 403 «Plan limit reached». Die Seite zeigte das als allgemeines «Failed to duplicate» (Duplizieren), bei «Blank» und «Use Template» gar nichts (nicht abgefangene Fehler). Jetzt erscheint bei allen drei Wegen «Limit deines Plans erreicht» mit Hinweis (Entwurf löschen oder Plan wechseln), andere Fehler als deutsche Meldung; das Titelfeld im Blank-Dialog ist mit seinem Label verknüpft. Die Limits selbst sind unverändert (Entscheid offen). Ob das Team des Kunden tatsächlich im Gratis-Plan ist, ist aus dem Screenshot geschlossen, nicht in der Datenbank geprüft. Geprüft: Typprüfung und Standardsuite grün; Browser (fiktive 403-Antworten, 390 px): alle drei Wege zeigen die Meldung ohne Seitenfehler.

## Garderoben-Aushang mit Variante-Kacheln 25.11.2026 (implementiert, nicht gemergt, nicht deployed)

Branch `ccr-7804b1ac-m73f52`. Anlass (Vince): Das «Match Pack» war für Garderobe und Bank zu textlastig. Neu auf der Spieltagsseite unter «Drucken»: «Garderobe · A4» (bis 6 Varianten, Raster 3 × 2) und «A3» (bis 12, Raster 4 × 3); weniger Varianten erhalten ein kleineres Raster mit grösseren Bildern, mehr gehen auf ein nummeriertes zweites Blatt. Eine Kachel pro Variante (Kürzel 1A/1B): Auge-Symbol **WENN** (Gegner erkennen, sonst «immer»), Hand-Symbol **SIGNAL** (sonst «kein Signal»), grosses Startbild mit Trikotnummern und Laufwegen, darunter «dann 2 › 3» als kleine Phasenleiste. Keine Rollenliste, kein Fliesstext, keine Namensschilder (Entscheid Vince: Bilder statt Text; dasselbe Blatt doppelt gedruckt dient als Bankkarte für Wechsel). Ergänzt (Entscheide Vince 25.11.): Angriff zuerst, Abwehr danach; jede Kachel trägt ein Etikett «Angriff» (grün, Pfeil) oder «Abwehr» (dunkel, Schild), Abwehr beginnt in neuer Zeile, wenn das weder Blatt noch Zeile kostet. Schützen für Elfmeter und Freistoss direkt (je bis 3, in Reihenfolge) werden in der Spieltags-Aufstellung gewählt, im bestehenden JSON-Feld `squad.takers` gespeichert (keine Migration) und erscheinen gross im Kopf des Aushangs. Der Aushang zeigt nur den für Spieler freigegebenen Stand wie die Spieler-App; nicht freigegebene Standards erscheinen als Kachel «Noch nicht für Spieler freigegeben». Die bisherige «Detailmappe (mehrseitig)» bleibt wählbar. Ältere Spielbretter ohne Varianten werden einmal migriert und als eine Kachel gedruckt (zuvor «Unbekannte Variante»).

Geprüft: `pnpm typecheck` grün; Standardsuite 134 Tests, 132 bestanden, 2 ohne Datenbank übersprungen; Layout-Regression (Kürzel, WENN/SIGNAL, Bilder innerhalb der Ränder, zweites Blatt, kleineres Raster, Sortierung, Etiketten, Schützen, Freigabehinweis); Schützenwahl im Browser gespeichert (PATCH enthält `squad.takers`). Browser (Chromium, API mit fiktiven Antworten): Klickweg «Drucken → Garderobe A4» lädt ein einseitiges PDF ohne Konsolenfehler; Probedrucke A4 (6 Kacheln) und A3 (11 Kacheln) als Bild geprüft. Nicht geprüft: Ausdruck auf Papier, echte Teamdaten, Speichern der Schützen gegen eine echte Datenbank.

## Standard-Profil beim Beitritt und Rollenvorschläge 25.11.2026 (implementiert, nicht gemergt, nicht deployed)

Branch `ccr-7804b1ac-m73f52`. Anlass (Vince): Viele Spieler zeigten in den Rollenvorschlägen dieselbe Zahl. Ursache belegt: Der Beitritt per QR/Link fragte nur Name, Nummer und Fuss (Fuss mit «rechts» vorausgewählt). Die Bewertung startet ohne Profildaten bei 55. Rollen wurden nur über englische Begriffe erkannt (deutsche Rollennamen = «allgemein» = 55). Die Trainer-Merkmale `strong_header` und `set_piece_specialist` wurden nicht gezählt.

- **Beitritt (Entscheid Vince 25.11.: alles Pflicht):** zweiter Schritt «Dein Standard-Profil» mit Grösse, starkem Fuss (ohne Vorauswahl), Kopfball und Tempo 1-5 (gespeichert als 2-10) sowie Katalog «Was machst du bei Standards gern?» (9 Rollen, mindestens eine). Der Server prüft alle Felder und nimmt nur Katalogmerkmale an; Selbstangaben erhalten das Merkmal `self_reported` («Selbstangabe»).
- **Bewertung:** deutsche Rollenbegriffe, Katalogmerkmale und alte Trainer-Merkmale zählen; Begründungen auf Deutsch. Ohne Profildaten zeigen Editor und Spieltags-Assistent «Profil unvollständig» statt einer Zahl.
- **Spielerliste:** Fuss, Grösse, Kopfball und Tempo direkt in der Zeile änderbar. Speichert der Trainer (Zeile oder Dialog), entfällt «Selbstangabe» (Entscheid Vince: Selbstangaben zählen sofort, markiert).
- Keine Datenbankmigration nötig (bestehende Spalten).

Geprüft (Node 22.23.5, pnpm 10.28.0, da Node 24 hier fehlt): `pnpm typecheck` grün; Standardsuite 130 Tests, 128 bestanden, 2 ohne Datenbank übersprungen; neue Regressionen für Bewertung und Beitrittsprüfung. Browser (Chromium, API durch fiktive Antworten ersetzt): Beitritt bei 390 px ohne horizontales Scrollen, gesendete Daten korrekt; Spielerliste bei 1366 und 390 px, Zeilenänderung entfernt `self_reported`. Nicht geprüft: echte Datenbank, Node 24/pnpm 11.25.0, physisches Handy. Bestehende Spieler behalten ihre Werte; ohne Profildaten erscheinen sie jetzt als «Profil unvollständig».

## Demo: Eckball «Kurz in den Rückraum» 25.11.2026 (implementiert, nicht deployed)

Branch `ccr-781f8f5c-1b6s2n`. Die öffentliche Demo enthält neben «Ecke · Erster Pfosten» den zweiten Standard «Ecke · Kurz in den Rückraum» (Marketing-Reel): drei Phasen, acht Rollen, fiktive Gegner (Positionen nach dem Reel `cover-b8.js`, Pfostenverteidiger damit die Sichtblocker beim Pass der 10 nicht im Abseits stehen), Spieleraufgabe und Quiz für Spieler 8 («Wann startest du aus dem Rückraum?»). Das Produktbeispiel auf Startseite und Demo-Übersicht wechselt zwischen beiden Standards, Liste, Editoransicht, Spielfeld, Quiz und Trainer-Rückmeldung zeigen beide. Die Legende der Spielertafel ist deutsch (Du, Mitspieler, Gegner, Dein Laufweg, Ball), ebenso die Legende der Demo-Editoransicht, die zuvor ausserhalb des sichtbaren Bereichs lag. Geprüft: `pnpm typecheck` grün, Standardsuite 126 Tests, 124 bestanden, 2 ohne Datenbank übersprungen (Node 22.23.5 und pnpm 10.28.0, da Node 24 in dieser Umgebung fehlt); Browser (Chromium) bei 390 und 1366 px gegen lokalen Production-Build. Nicht geprüft: Node 24/pnpm 11.25.0, echtes Touchgerät. Weiterhin englisch: Spieleransicht `PlayerPWA` und `PlayerQuiz` (echte, datenbankgestützte Links).

## Marktstart-Vorbereitung 24.11.2026 (implementiert, nicht gemergt, nicht deployed)

Branch `ccr-781f8f5c-1b6s2n`. Anmeldeherkunft: `utm_source`/`utm_medium`/`utm_campaign` und fremder Referrer-Host werden beim ersten Aufruf im Tab im `sessionStorage` gehalten und bei E-Mail- oder Google-Registrierung serverseitig validiert (max. 100 bzw. 253 Zeichen, sonst `null`) in vier neuen nullbaren `users`-Spalten gespeichert. Additive Migration `lib/db/migrations/20261124_signup_attribution.sql` ist **in keiner Replit-Datenbank angewandt**; vor dem Deployment nach Backup in Entwicklung und Produktion gezielt anwenden, sonst scheitern Registrierung und Anmeldung (Drizzle liest alle `users`-Spalten). Auswertung als SQL in [LAUNCH](LAUNCH.md). Datenschutzseite um die Herkunftsspeicherung ergänzt. Checkout erlaubt Stripe-Promotion-Codes (`allow_promotion_codes`); keine Gutscheine angelegt, keine Preise geändert, Pilotmodus unverändert aktiv.

Stripe-Einrichtung (Entscheid Vince 24.11.): idempotentes Skript `scripts/src/stripe-setup.ts` für Schema, Webhook, Produkte/Preise und Startrabatt (erster Monat gratis für Solo Coach und Team, Code nur für Erstkunden bis 31.01.2027 23:59:59 Europe/Zurich); ersetzt `seed-stripe-products.ts`. Ablauf Test → Live in [DEPLOYMENT](DEPLOYMENT.md#stripe-einrichtung-per-skript-einmal-test-einmal-live). Nur mit Mocks getestet; in keinem Stripe-Modus ausgeführt.

Geprüft lokal (Node 24.22.3, pnpm 11.25.0): `pnpm typecheck` grün; Standardsuite 119 Tests, 117 bestanden, 0 fehlgeschlagen, 2 ohne Datenbank übersprungen; beide DB-Tests separat gegen isolierte lokale PostgreSQL-16-Datenbanken bestanden (Herkunft 2/2, Pilot 3/3); Production-Build erfolgreich. Nicht im Browser geprüft. Stripe-Testabnahme nicht durchgeführt: in der Agentenumgebung besteht kein Stripe- oder Replit-Connector-Zugang.

## Veröffentlichung der Varianten und Sammlungen

[PR #7](https://github.com/PerformIQ-GmbH/setpiece/pull/7) ist als `cafea862b725b0d5037a459baf62600c1370013b` in `main` gemergt. Die [CI](https://github.com/PerformIQ-GmbH/setpiece/actions/runs/42408841110) war auf Linux und Windows erfolgreich. Der Replit-Arbeitscommit `f1c1dc3` hatte vor dem Publish einen identischen Dateibaum. Replit bestätigte den Live-Status und die öffentliche Domain lieferte anschliessend das neue Bundle mit der Sammlungsoberfläche aus.

Die additive Sammlungsmigration wurde getrennt in Entwicklung und Produktion angewandt und Tabelle und Index wurden in beiden Umgebungen bestätigt. Das Produktionsbackup vom 07.11.2026 um 21:06 Uhr (Europe/Zurich) wurde mit PostgreSQL 16.15 erstellt und verschlüsselt ausserhalb des Repository gesichert. Wiederherstellung, Inventar und Anzahl der Kernzeilen sowie die Migration wurden in einem separaten lokalen PostgreSQL geprüft. Der vollständige fiktive Trainer- und Spielerablauf mit Sammlungszugriff lief zusätzlich gegen eine isolierte Datenbank mit dem wiederhergestellten Schema.

Öffentliche Abnahme: Health-Endpunkt 200, geschützter Sammlungsendpunkt ohne Sitzung 401 mit `no-store`, fiktive Demoantwort erscheint in der Trainer-Rückmeldung. Authentifizierte Schreibvorgänge wurden im isolierten Test durchgeführt.

## Aktueller Produktionsstand

Das erste Editorupdate verbessert das Ziehen von Linien und Endpunkten, das Zeichnen ab Spieler und Ball, den Kontrast, die Tastaturhilfe sowie die Laufwegzuordnung in Editor, Spieleransicht und Export. [Lieferstatus, Modelle und Abnahme](EDITOR-DELIVERY.md).

Am 04.11. bestanden 89 Tests und der Produktionsbuild. Ein PostgreSQL-Test wurde ohne separate Testdatenbank übersprungen. Desktop und 390 px wurden im Browser geprüft, einschliesslich Passziehen ab Ball am 05.11. Ein physisches Touchgerät wurde dafür noch nicht eingesetzt.

Am 05.11. wurde [PR #6](https://github.com/PerformIQ-GmbH/setpiece/pull/6) nach grüner [CI auf Linux und Windows](https://github.com/PerformIQ-GmbH/setpiece/actions/runs/41906378360) als `6f734842e823889ec596aa447875230deee9148d` gemergt. Replit veröffentlichte am 07.11. den Arbeitsstand `e89ff8bcf9035d734bf4313e07afffbce786f17c` mit identischem Dateibaum. Das JavaScript-Bundle wechselte, der Gesundheitsendpunkt antwortete mit HTTP 200 und die fiktive Demo verarbeitete die Spielerantwort bis zur Rückmeldung. Die früheren Pilotbelege unten beschreiben den Release vom 30.10.

PR #7 liefert eigene Gegnerpositionen und Spieleraufträge pro Variante, einen getrennten Entwurf mit ausdrücklicher Spielerfreigabe sowie Quiz und Rückmeldung je Aufgabe. Der Trainerablauf mit Variantenkopie, Phase, Pfeiltaste und Rollenauftrag wurde lokal geprüft.

Im Trainer-Playbook können eigene Standards nach Titel und vorhandener Kategorie gefiltert werden. Trefferzahl, kombinierte Filter und Zurücksetzen wurden mit fiktiven Daten bei 390 und 1366 px im Browser geprüft. Die Vorlagen haben ihren eigenen Filter.

Trainer können pro Team benannte Sammlungen anlegen, bearbeiten und löschen und die Auswahl beim Hinzufügen von Standards zu einem Spieltag filtern. API-Regressionen prüfen Teamtrennung und Trainerrechte.

Editor-Audit vom 31.10.2026: Originaleditor lokal mit ausschliesslich fiktiven In-Memory-Daten bei Desktop- und Smartphonebreite bedient. Linienkörper-Drag, Einstieg am Spieler, Farbauswahl und phasenübergreifende Gegnerpositionen als konkrete Probleme bestätigt. [Audit und priorisierter Plan](EDITOR-AUDIT-2026-10-31.md). Entwicklungseinstieg unter tests/editor-audit.html; keine Änderungen am Produktionseditor, kein neuer Release.

| Schritt | Beleg |
| --- | --- |
| Implementiert | Auditkorrekturen, bereitgestellte blaue Marke, metrische Spielfeldgeometrie, fünf persönliche 30-Tage-Piloten und Replit-Konfiguration |
| Geprüft | 74 synthetische Regressionen; zusätzlicher echter PostgreSQL-Test für Einlösung/Parallelität; vollständiger isolierter Trainer-/Spielerablauf |
| Gemergt | PR #4 und #5 in PerformIQ-GmbH/setpiece |
| Deployed | Runtime-Commit cb54521825a6a35824b4964ab2683ecdf8a8fc0a; Replit bestätigte «Congratulations! Your project is live» am 30.10.2026; öffentliche Abnahme bis 19:02 UTC |
| Live verifiziert | Neue deutsche Startseite mit bereitgestelltem Logo, öffentliche Demo, Smartphonebreite 390 px, Quizantwort → fiktive Trainer-Rückmeldung, korrigierte Spielfeldlinien |

GitHub-Prüfung für PR #5, Head eb71c585ecb57575fa94bd9df2afc0af2c3ec4df: [CI 41109559149](https://github.com/PerformIQ-GmbH/setpiece/actions/runs/41109559149), Linux und Windows erfolgreich. PR #4: [CI 41106476564](https://github.com/PerformIQ-GmbH/setpiece/actions/runs/41106476564) erfolgreich. Die späteren Dokumentationsänderungen sind kein weiterer App-Release.

## Liveprüfungen ohne schreibende Testfixtures

- /api/healthz: 200, JSON; /api/auth/user: 200; privater Teamendpunkt ohne Sitzung: 401. Private API-Antworten tragen no-store.
- /api/templates: 200 mit zehn Vorlagen. Damit ist auch ein tatsächlicher Datenbanklesezugriff in der Produktions-App bestätigt.
- /api/pricing: 200, keine buchbaren Stripe-Preis-IDs im Pilotmodus.
- Alter Admin-Tarifendpunkt: 404; bezahlter Checkout: 503 im Pilotmodus. Keine Livezahlung durchgeführt.
- /demo, /login, lokale Schriftdateien und absolute Schrift-/Iconpfade bei tiefen Links erfolgreich erreichbar.
- Öffentliche Demo mit fiktiven Daten: Antwort für Spieler 9 erhöht die passende Trainer-Rückmeldung von eins auf zwei. Keine Demoantwort wird serverseitig gespeichert.
- Smartphoneansicht und Spielfeld geprüft; keine physische iPhone-/Android-Abnahme in diesem Lauf.

Belege ausserhalb Git im Arbeitsordner audit-2026-10-28: 32-pilot-smoke.png, 33-replit-live-confirmation.png, 35-live-mobile.jpg, 36-live-mobile-demo.jpg, 37-live-home.jpg, 38-live-mobile-pitch.jpg.

## Fünf Testtrainer

Vince organisiert fünf Trainer. Jeder erhält einen eigenen zufälligen Einladungscode. Solo Coach gilt für ein kostenloses Team während 720 Stunden ab Einlösung; keine Zahlungsangaben und kein automatisches kostenpflichtiges Abo. Wiederholung verlängert nicht, bezahlte Tarife werden nicht verändert. Fünf Hashes wurden in Produktion eingerichtet; vor Veröffentlichung waren alle fünf Plätze unbenutzt. Klartextcodes und die Startanleitung liegen privat ausserhalb Git.

Der vollständige HTTP-Abnahmelauf nutzte eine frische isolierte Datenbank: Registrierung zweier fiktiver Trainer → Eigentümerprüfung des Pilotcodes → Teamtrennung → Standard → Rolle/Zuweisung → Freigabe → beschränkter Spielerlink → Quiz → korrektes Trainerergebnis → Linkwiderruf → gesperrter Checkout → Logout mit Sessionwiderruf. Mailversand war dort deaktiviert.

## Sicherung und Betrieb

Produktionssicherung im PostgreSQL-Custom-Format erstellt und in eine separate PostgreSQL-Instanz erfolgreich zurückgespielt. Dauerhafte private lokale Kopie mit Windows-DPAPI geschützt; Entschlüsselungsprobe und Archiv-Hash stimmen überein. Replit-Wiederherstellung umfasst derzeit sieben Tage. Details und Fristen: [PILOT-DATA-NOTES](PILOT-DATA-NOTES.md).

Replits erster Veröffentlichungsversuch schlug automatisch die Löschung der neuen Pilot-Tabelle vor, weil sie in der Entwicklung fehlte. Dieser Vorgang wurde abgebrochen, nicht bestätigt. Anschliessend dieselbe additive Tabelle auch in der getrennten Entwicklungsdatenbank angelegt; keine Produktionsdaten durch Entwicklungsdaten ersetzt. Die kopierten Testdaten/Sicherungszwischenstände wurden vor Deployment aus dem Projekt entfernt.

Replits interner pnpm-10.26.1-Installer brauchte confirmModulesPurge=false für den nicht-interaktiven Austausch generierter Abhängigkeiten. Exakter Frozen-Install ohne Terminal auf Replit erfolgreich (13.8 Sekunden), danach Production-Build erfolgreich. CI und Artefakt-Builds verwenden pnpm 11.25.0. Die zusätzliche Produktionsvariable CI=true allein erreichte den automatischen Installationsschritt nicht.

Die bestehende Resend-Verbindung ist vorhanden, konfigurierter Absender setpiece@performiq.ch. Tatsächliche Zustellung einer Bestätigungs-/Resetmail wurde nicht durch Versand an einen realen Empfänger getestet.

## Vor Nutzung mit echten Spielerdaten und vor bezahltem Angebot offen

1. Vince verlangt echte Spielerdaten. Vereinsvertretung, Information von Spielern/gegebenenfalls Eltern und [Pilotvereinbarung](pilot/VEREINBARUNG-ENTWURF.md) vor deren Eingabe abschliessen. Keine Gesundheits-/Verletzungsdaten im Pilot.
2. Replit Pro wird laut Vince geschäftlich für PerformIQ GmbH genutzt. Schweizer Auslandgarantien/Ergänzungen zu den Anbieterbedingungen noch bestätigen lassen. Eine konkrete Anfrage ist vorbereitet; kein Versand ohne ausdrückliche Freigabe. Das öffentliche DPA allein ist keine individuelle Prüfung.
3. Bestätigte Aufbewahrung: bei Nichtweiterführung Export anbieten und Team-/Spielerdaten innerhalb weiterer 30 Tage nach Pilotende betreut löschen; zusätzliche manuelle Pilot-Sicherungen maximal 30 Tage. Keine automatische Löschfunktion oder abgeschlossene Kontolöschung behaupten.
4. Erste tatsächliche Mailzustellung und Nutzung auf den realen Geräten der Trainer abnehmen. Vollständiger Selbstbedienungs-Export und Konto-/Teamlöschung stehen nicht zur Verfügung; Berechtigungsprüfung und betreute Bearbeitung über contact@performiq.ch.
5. Stripe-Verbindung, Kontozuordnung, Testmodus, Webhook-Retry/Kündigung und Livepreise vor Aktivieren bezahlter Abschlüsse separat abnehmen. Im Pilot ist Checkout ausdrücklich gesperrt.
6. Alter gemeinsamer Adminschlüssel ist im Code abgeschafft, der Live-Endpunkt entfernt. Entfernung alter gespeicherter Secret-Kopien bleibt betrieblich zu bestätigen.

Kein Ads-Kauf und kein neuer kostenpflichtiger Replit-Agentauftrag erfolgt. Letzter abgelesener Kontostand: USD 85.22 Restguthaben und USD 14.87 periodenweiter Verbrauch über alle Projekte, Auto-reload aus. Infrastrukturverbrauch dieses Laufs nicht einzeln zugeordnet und nicht als null verbucht.

## Verlauf

- 28.10.: Auditbasis main 6b238c59267efbf285359c0a80dbf7ac824d9403; Organisationstransfer nach PerformIQ-GmbH bestätigt.
- 29.10.: bereitgestelltes Logo und Spielfeldkorrekturen integriert; Geometrie-, SVG-, Export- und Browserbelege im Auditordner.
- 30.10.: 30-Tage-Pilot, Sicherung/Restore, Gesamtabnahme, PR #4/#5 und Replit-Deployment. Alte abweichende Replit-main-Stände in Backup-Branches erhalten; kein Force-Push.

## 27.12.2026 · Kurze Ecke mit Doppelpass

Die Szene Aston Villa gegen Bournemouth zeigt einen Kurzpass auf die entgegenkommende 30, die den Eckschützen an der Grundlinie wieder einsetzt. Nach dem flachen Zuspiel schliesst Cook mit der Hacke ab. Vorlage, Rollen, Ablauf, Clipbeschreibung und Profil wurden auf dem Zweig fix/cook-corner korrigiert. Die Laufwege sind aus der Szene abgeleitet. Der bestehende Schlüssel und die Video-URL bleiben erhalten.

57 lokale Tests bestanden (library-data, template-filters, editor-interaction, editor-snap-feedback). Die Auswahl über --slug=ecke-angetippt-dribbling wurde gegen eine Testdatenbank im Speicher geprüft. Erst nach Releasefreigabe den gezielten Bibliotheksabgleich vornehmen. Zuerst den Trockenlauf ohne --apply prüfen. Bei «skip» einen manuellen Editorstand vergleichen. Kein automatisches Überschreiben bestehender Teamkopien. Weder Deployment noch Schreibzugriff auf die Live-Datenbank. Nachtrag 29.12.2026: Die korrigierte Vorlage ist live.

## Français · 28.12.2026

Französisch für öffentliche Seiten, Demo, Einrichtung, Dashboard, Bibliothek, Editor und die kurze Ecke mit Doppelpass. Aufruf über ?lang=fr wählt die Sprache für diesen Tab, die manuelle Wahl bleibt gespeichert. Die erste Kampagnenkennung bleibt beim Sprachwechsel erhalten. Keine Migration, keine Änderungen an Teamkopien. Andere Vorlagen, Teile des Spieler- und Spieltagbereichs und Servertexte können weiter auf Deutsch erscheinen. Lokaler Produktionsbuild und TypeScript erfolgreich. Live-Freigabe gilt für diesen Stand einschliesslich #48 und #49, nicht für Mailversand. Nachtrag 29.12.2026: live.
