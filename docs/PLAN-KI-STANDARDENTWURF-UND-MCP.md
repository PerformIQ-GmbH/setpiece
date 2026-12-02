# SETPIECE · Skizzenimport und Agentenzugriff im Team-Tarif

Stand 02.12.2026 · Umsetzung von Vince beauftragt · Pilotfreigabe offen

## Empfehlung

Zuerst «Mit KI importieren» im Playbook pilotieren. Ein Trainer fotografiert eine Skizze, erhält einen editierbaren Standard und korrigiert offene Punkte direkt am Spielfeld. Danach denselben Entwurfsdienst für strukturierte Texte aus Claude, ChatGPT und anderen kompatiblen Clients öffnen. So bleibt der Handy-Ablauf unabhängig vom verwendeten KI-Client.

| Einstieg | Nutzen und Aufwand |
| --- | --- |
| **A · Foto zuerst, dann Text und MCP** | Empfohlen. Löst das Abzeichnen direkt am Spielfeld. Die Arbeit an Format, Validierung und Editor steht später beiden Eingängen zur Verfügung. |
| B · Text und MCP zuerst | Schnell testbar, wenn Trainer ihre Standards bereits ausführlich im Chat beschreiben. Die Anbindung und der zusätzliche Login fallen an, bevor die Tafelarbeit einfacher wird. |
| C · Foto und MCP gleichzeitig | Beide Zugänge sind sofort da. Der Pilot müsste Bildqualität, mobiles UX, Schreibrechte und zwei Client-Ökosysteme gleichzeitig absichern. |

## Trainerablauf im Pilot

1. Im Team-Playbook **Mit KI importieren** öffnen. Ein Foto oder Screenshot mit einer Ecke auswählen. Den sichtbaren Spielfeldausschnitt und die Spielrichtung bestätigen. Optional in einem Satz erläutern, was gestrichelte und durchgezogene Pfeile in der Skizze bedeuten.
2. In der Vorschau eigene Spieler, Gegner, Ball, Läufe und Pässe prüfen. Uneindeutige Stellen direkt am Element markieren. Bei schlecht lesbaren Skizzen Auswahl anbieten, etwa «Pass», «Laufweg» oder «weglassen». Unbekannte Rollen dürfen offen bleiben. Das Bild kann optisch als Referenz eingeblendet werden, solange der Nutzer korrigiert.
3. **Als Entwurf übernehmen** erstellt Rollen, Ankerpunkte und die Zeichnung im bestehenden Editor. Rollen heissen beispielsweise «Kurzer Pfosten» oder «Rückraum». Die Zuweisung an den Kader erfolgt durch den Trainer. Für die Spieler gilt die bestehende Freigabe.
4. Nach dem ersten Pilot folgt «Als neue Variante importieren» im Editor. Der Trainer wählt den betreffenden Standard und entscheidet, welche bestehenden Rollen zu den erkannten Rollen passen. Ein bestehender Standard behält seine veröffentlichte Fassung bis zur nächsten ausdrücklichen Freigabe.

## KI-Vorschläge mit Mehrwert

Übertragene Elemente und angebotene Ergänzungen in der Vorschau sichtbar unterscheiden. Zu einer defensiven Ecke könnten zwei konkrete Vorschläge erscheinen, etwa «Rückraumschütze zuordnen» und «Wer verfolgt den Ausführenden beim Hinterlaufen?». Auf Klick kommt nur die gewählte Ergänzung in den Entwurf. Wo möglich ein bestehendes SETPIECE-Muster als Ausgangspunkt anbieten. Beispiel aus der Bibliothek ist Paris FC bei kurzer Ecke mit getrennten Aufgaben für Empfänger, Ausführenden und dritte Anspielstation.

Im Pilot eine Skizze pro Import, angreifende und defensive Ecken, eine Variante mit bis zu drei klar erkennbaren Phasen. Mehrseitige Zeichnungen, Trainingstafeln ohne Spielfeld und weitere Standardtypen folgen bei nachgewiesenem Bedarf. Ein Textfeld zum Einfügen eines strukturierten Vorschlags bleibt der Einstieg für Trainer ohne kompatiblen MCP-Zugang.

## Technik und Zugriff

- Bild und Text liefern denselben validierten Entwurf mit Kategorie, Spielfeldorientierung, temporären Rollen-IDs, Ball, Gegnern, Phasen und referenzierten Wegen. Ausgabe serverseitig prüfen. Auf dem Halb- oder Ganzfeld gültige Koordinaten, vorhandene Anker, eindeutige Rollen und eine korrekte Unterscheidung zwischen Phase und Alternativvariante erzwingen. Die existierenden Board-Varianten und das Rollen-ID-Remapping weiterverwenden.
- Vor dem Bildversand Dateityp, Grösse und dekodierte Pixel prüfen. Bildausschnitt und Metadaten lokal vorbereiten. Für den Pilot einen Modellaufruf pro Bild vorsehen, Kosten je brauchbarem Entwurf messen und Originale nach der Kurzzeitverarbeitung löschen. Anbieter, Speicherregion und Vertragsbedingungen vor Test mit Vereinsmaterial festlegen. Bis dahin fiktive Tafeln und Rollen verwenden.
- Den Entwurf erst nach Annahme atomar speichern. Doppelter Klick oder wiederholter MCP-Aufruf erzeugt denselben Entwurf. Die Oberfläche zeigt fehlgeschlagene Analyse, Abbruch und erneuten Versuch. Das Kontingent pro Team wird serverseitig geprüft.
- Remote-MCP über HTTPS mit OAuth und PKCE. Ein Head Coach aktiviert die Verbindung für ein ausgewähltes Team und kann sie widerrufen. Jeder Aufruf prüft Nutzer, Trainerrolle, Team, Freigabe und wirksamen SETPIECE-Team-Tarif. Im Pilot darf der Connector die kuratierte Bibliothek durchsuchen und private Entwürfe im freigegebenen Team erstellen. Zum Ergebnis liefert er den Editor-Link. Freigabe, Spielerzuordnung und Löschung erfolgen in der App. Keine allgemeinen Kader- oder Feedbackdaten über den Connector.
- Claude dokumentiert Remote-MCP über Custom Connectors mit je nach Organisation erforderlicher Freigabe. ChatGPT dokumentiert volle Custom-MCP-Schreibfunktionen für Business und Enterprise/Edu im Web. SETPIECE-Team-Tarif und Client-Berechtigungen sind zwei getrennte Voraussetzungen. Bilder werden in SETPIECE hochgeladen, damit der Ablauf auch ohne Dateitransfer des Connectors funktioniert. [Claude Custom Connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [ChatGPT Custom MCP](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) · [MCP-Autorisierung](https://modelcontextprotocol.io/specification/latest/basic/authorization)

## Pilot und Entscheidungen

| Etappe | Verantwortung | Abnahme |
| --- | --- | --- |
| Fotoablauf und Erkennung | Mia für das UX, Nora für Upload und Entwurfsdienst | 30 fiktive Skizzen bei verschiedenen Lichtverhältnissen, Perspektiven und Pfeilkonventionen. Ziel sind mindestens 80 % brauchbare Vorlagen mit höchstens zwei taktischen Korrekturen. |
| Kleiner Team-Pilot | Alex integriert, Leo überprüft | Vier Teams während zwei Trainingswochen. Zeit vom Foto bis zum bearbeitbaren Entwurf messen. Ziel ist ein Median unter zwei Minuten und mindestens 30 % schneller als manuelles Zeichnen derselben Szene. Fehlschläge und Kosten pro brauchbarem Entwurf erfassen. |
| MCP-Pilot | Nora für OAuth und Limits, Leo für unabhängige Abnahme | Je ein echter Claude- und ChatGPT-Business-/Enterprise-Durchlauf mit fiktiven Teams. Fremdteam, Downgrade, Widerruf, Wiederholung, Kostenlimit, Timeout und partiellen Schreibfehler prüfen. |
| Tarifentscheidung | Vince | Pilotdaten prüfen und erst dann Anbieter, Kontingent und Kundeneinführung entscheiden. Der Vorschlag setzt keine Preisänderung voraus. |

Auf 390 und 1280 Pixel Breite müssen Trainer die Aktion finden, den Upload abbrechen und unklare Elemente per Touch und Tastatur korrigieren können. Die Tests bestätigen, dass doppelte Anfragen genau einen privaten Entwurf erzeugen und bereits freigegebene Spieleransichten unverändert bleiben.

Nora hat Architektur und Clientgrenzen geprüft. Mia hat Einstieg, Vorschau und Korrekturen anhand des heutigen Playbooks und Editors geprüft. Alex empfiehlt Option A. Leo übernimmt die unabhängige Vorabnahme, bevor Vince über die Freigabe des Piloten entscheidet. [PerformIQ Company OS](https://github.com/PerformIQ-GmbH/performiq-company-os/blob/main/ops/AI_DELIVERY_WORKFLOW.md)
