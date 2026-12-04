import type { ReactNode } from 'react';
import { PublicLayout } from '@/components/PublicLayout';
import { Link } from 'wouter';

export function Contact() {
  return <PublicLayout><section className="mx-auto max-w-3xl px-5 py-12 sm:px-8">
    <h1 className="font-display text-4xl font-semibold">Impressum</h1>
    <p className="mt-6 text-lg leading-relaxed text-muted-foreground">SETPIECE wird von der PerformIQ GmbH angeboten.</p>
    <address className="mt-6 not-italic leading-relaxed">PerformIQ GmbH<br />Michael-Maggi-Strasse 8<br />8046 Zürich, Schweiz</address>
    <p className="mt-5 text-sm leading-relaxed text-muted-foreground">Geschäftsführer: Vincenzo Zinna<br />UID: CHE-273.630.741</p>
    <p className="mt-6">Bei Fragen zum Produkt, zu deinem Konto oder zu einem Tarif erreichst du uns unter <LegalLink href="mailto:contact@performiq.ch">contact@performiq.ch</LegalLink>.</p>
    <p className="mt-10 text-sm text-muted-foreground"><Link href="/datenschutz" className="underline underline-offset-4">Datenschutz</Link> · <Link href="/agb" className="underline underline-offset-4">AGB</Link></p>
  </section></PublicLayout>;
}

function LegalLink({ href, children }: { href: string; children: string }) {
  return <a href={href} className="text-primary underline underline-offset-4">{children}</a>;
}

function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return <section>
    <h2 className="font-display text-2xl font-semibold">{title}</h2>
    <div className="mt-3 space-y-3 text-muted-foreground">{children}</div>
  </section>;
}

const cloudHosting = import.meta.env.VITE_SETPIECE_HOSTING === 'google-cloud';

export function Privacy() {
  return <PublicLayout><article className="mx-auto max-w-3xl space-y-8 px-5 py-12 leading-relaxed [overflow-wrap:anywhere] sm:px-8">
    <h1 className="font-display text-4xl font-semibold">Datenschutzerklärung für SETPIECE</h1>
    <LegalSection title="Verantwortlichkeit und Kontakt">
      <p>Die PerformIQ GmbH, Michael-Maggi-Strasse 8, 8046 Zürich, Schweiz, ist für die Bearbeitung deiner Kontodaten und den Betrieb von SETPIECE verantwortlich. Du erreichst uns unter <LegalLink href="mailto:contact@performiq.ch">contact@performiq.ch</LegalLink>. Für die vom Verein verwalteten Team- und Spielerdaten entscheidet der Verein über die Bearbeitung. PerformIQ bearbeitet diese Daten im Auftrag des Vereins. Bei Fragen zu deinen Spielerdaten wende dich an deinen Verein.</p>
    </LegalSection>
    <LegalSection title="Konto, Team und Rückmeldungen">
      <p>Für das Trainerkonto bearbeiten wir Namen, E-Mail-Adresse, einen Passwort-Hash und Anmeldedaten. Kontoaktivierung und Passwortzurücksetzung erfolgen per E-Mail. Bei freiwilliger Google-Anmeldung erhalten wir aus deinem Google-Konto E-Mail-Adresse, Namen und gegebenenfalls Profilbild.</p>
      <p>Trainer können für die Vorbereitung und Vermittlung von Standards unter anderem Spielernamen, Trikotnummern, Rollen, Trainingsnotizen und Standardzuweisungen erfassen. SETPIECE verarbeitet Zugriffe auf freigegebene Links, Bereitschaft, Quizantworten, Ergebnisse und Zeitpunkte für die Trainer-Rückmeldung. Der Verein informiert seine Spieler und klärt bei Junioren die nötige Einbindung der Erziehungsberechtigten. Der Pilot beschränkt sich auf die nötigen Angaben und schliesst Gesundheitsdaten, Verletzungsdaten und private Kontaktdaten aus.</p>
      <p>Spielerlinks und QR-Codes sind vertraulich. Empfänger des Links können die freigegebenen Inhalte sehen. Der Trainer kann den Zugriff einschränken und widerrufen. In der öffentlichen Demo bleiben Antworten zu fiktiven Spielern in deinem Browser.</p>
    </LegalSection>
    <LegalSection title="Hosting und technische Protokolle">
      {cloudHosting
        ? <p>Wir betreiben die SETPIECE-Anwendung und ihre PostgreSQL-Datenbank auf Google Cloud in Zürich (Schweiz). Google bearbeitet Kundendaten gemäss seinem <LegalLink href="https://cloud.google.com/terms/data-processing-addendum">Cloud Data Processing Addendum</LegalLink>. Für Support und andere Dienstfunktionen können Google und seine <LegalLink href="https://cloud.google.com/terms/subprocessors">Unterauftragsbearbeiter</LegalLink> auch ausserhalb der Schweiz tätig werden. Bei erforderlichen Übermittlungen in Staaten ohne angemessenes Datenschutzniveau verwenden wir die anwendbaren Garantien gemäss Schweizer Datenschutzrecht, insbesondere geeignete Standardvertragsklauseln, soweit diese für den jeweiligen Dienst gelten.</p>
        : <p>Die SETPIECE-Anwendung läuft bei Replit in der Region North America. Die PostgreSQL-Produktionsdatenbank liegt in den USA (AWS us-east-1). Die automatische Replit-Wiederherstellung umfasst derzeit sieben Tage. Informationen zur Bearbeitung findest du in den <LegalLink href="https://replit.com/privacy-policy">Datenschutzhinweisen von Replit</LegalLink>.</p>}
      <p>Für Betrieb, Sicherheit und Fehleranalyse verarbeiten wir technische Angaben zu Anfragen, etwa Zeitpunkt und Antwortstatus. Beim Begrenzen von Anmeldeversuchen verwenden wir vorübergehend IP-Adressen und gehashte Anmeldekennungen.</p>
    </LegalSection>
    <LegalSection title="E-Mail, Zahlungen und optionale Dienste">
      <p>Resend (Plus Five Five, Inc.) versendet Kontomails. Resend erhält die Empfängeradresse und den Nachrichteninhalt, einschliesslich des Bestätigungs- oder Resetlinks. Die Versanddomain nutzt die Resend-Region Irland. Resend speichert E-Mail-Inhalte, Zustellprotokolle und Kontodaten gemäss seinen <LegalLink href="https://resend.com/security/gdpr/">Datenschutzinformationen</LegalLink> in den USA. Bei der optionalen Anmeldung mit Google gelten zusätzlich die <LegalLink href="https://policies.google.com/privacy">Datenschutzhinweise von Google</LegalLink>.</p>
      <p>Bei einem kostenpflichtigen Abo verarbeitet Stripe als Zahlungsdienstleister die Zahlungs- und Rechnungsangaben. SETPIECE erhält Angaben zur Kundenzuordnung und zum Abostatus. Stripe kann Daten auch ausserhalb der Schweiz bearbeiten. Einzelheiten stehen in den <LegalLink href="https://stripe.com/ch/privacy">Datenschutzhinweisen von Stripe</LegalLink>.</p>
      <p>Zeigt ein freigegebener Standard ein eingebettetes Video, kann der Videodienst beim Laden oder Abspielen technische Verbindungsdaten erhalten. Wenn dein Team zur KI-Entwurfsfunktion zugelassen ist und du aktiv eine Analyse startest, werden die eingereichte Skizze oder der Text an den für die Funktion konfigurierten KI-Dienst übermittelt. Verwende dafür Material ohne Personendaten. Wenn dein Team einen KI-Assistenten über einen Connector verbindet, erhält der gewählte Assistent die Daten, die er über die freigegebenen Funktionen abruft. Berechtigte Trainer können die Verbindung in SETPIECE widerrufen.</p>
    </LegalSection>
    <LegalSection title="Speicherung im Browser">
      <p>Wir nutzen Sitzungscookies für die Anmeldung und ein vorübergehendes Sicherheitscookie bei der Google-Anmeldung. Der Browser merkt sich Einstellungen und die Auswahl im Spielerzugang. Ein Serviceworker speichert öffentliche App-Dateien. Bei der Registrierung kann SETPIECE Kampagnenparameter und die verweisende Domain zur Auswertung der Herkunft von Registrierungen speichern. Die Browserdaten kannst du in den Einstellungen deines Browsers entfernen.</p>
    </LegalSection>
    <LegalSection title="Aufbewahrung und deine Rechte">
      <p>Kontodaten bearbeiten wir für die Dauer der Nutzung und soweit erforderlich zur Abwicklung, Sicherheit oder Erfüllung gesetzlicher Pflichten. Für Pilot-Teams ohne vereinbarte Weiterführung bieten wir nach den 30 Testtagen einen Export an und löschen Team- und Spielerdaten innerhalb weiterer 30 Tage. Zusätzliche manuelle Pilot-Sicherungen werden höchstens 30 Tage aufbewahrt. Automatische Sicherungen folgen der jeweils konfigurierten Aufbewahrungsfrist.</p>
      <p>Für Auskunft, Berichtigung, Herausgabe oder Löschung schreibe an <LegalLink href="mailto:contact@performiq.ch">contact@performiq.ch</LegalLink>. Gib das betroffene Konto oder Team an. Bei Spielerdaten kannst du dich an deinen Verein wenden. Gesetzliche Aufbewahrungspflichten und bestehende Sicherungsfristen werden bei der Bearbeitung berücksichtigt. Du kannst dich auch an den <LegalLink href="https://www.edoeb.admin.ch/">Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten (EDÖB)</LegalLink> wenden.</p>
    </LegalSection>
  </article></PublicLayout>;
}

export function Terms() {
  return <PublicLayout><article className="mx-auto max-w-3xl space-y-8 px-5 py-12 leading-relaxed [overflow-wrap:anywhere] sm:px-8">
    <div>
      <h1 className="font-display text-4xl font-semibold">Allgemeine Geschäftsbedingungen</h1>
      <p className="mt-4 text-muted-foreground">Für SETPIECE by PerformIQ</p>
    </div>
    <LegalSection title="Anbieterin und Leistung">
      <p>SETPIECE ist ein Online-Werkzeug der PerformIQ GmbH, Michael-Maggi-Strasse 8, 8046 Zürich, Schweiz. Trainer und Vereine können damit Standards vorbereiten, Rollen zuweisen und Aufgaben per Link oder QR-Code teilen. Die Rückmeldung zeigt, wie Spieler Aufgaben beantwortet haben. Der Funktionsumfang ergibt sich aus dem gewählten Tarif und einer allfälligen separaten Vereinbarung.</p>
    </LegalSection>
    <LegalSection title="Konto und Teamzugänge">
      <p>Wer für einen Verein handelt, muss zur Nutzung im Namen des Vereins berechtigt sein. Halte dein Konto und deine Zugangsdaten geschützt. Teile Spieler- und Einladungslinks nur mit den vorgesehenen Empfängern und widerrufe sie bei Fehlversand oder wenn der Zugriff enden soll. Erfasse oder teile nur Inhalte, für deren Nutzung du berechtigt bist.</p>
      <p>Du behältst die Rechte an deinen Inhalten. PerformIQ darf sie im vereinbarten Umfang bearbeiten, speichern und den von dir bestimmten Empfängern anzeigen, soweit dies für die Bereitstellung von SETPIECE erforderlich ist.</p>
    </LegalSection>
    <LegalSection title="Kostenlose Nutzung, Pilot und Abos">
      <p>Die Registrierung ist kostenlos. Ein persönlicher Pilotcode schaltet Solo Coach für ein Team während 30 Tagen frei. Nach Ablauf gelten die Grenzen des kostenlosen Tarifs. Der Pilot führt zu keiner automatischen kostenpflichtigen Buchung.</p>
      <p>Ein kostenpflichtiges Abo kommt durch den bestätigten Abschluss im Checkout zustande. Preis, Leistungsumfang und Abrechnungszeitraum werden vor dem Abschluss angezeigt. Die Zahlung erfolgt über Stripe. Monatliche Abos verlängern sich monatlich, bis sie gekündigt werden. Ein bestehendes Abo kannst du in den Einstellungen verwalten und zum Ende des laufenden Abrechnungszeitraums kündigen. Bei Fragen oder Problemen hilft <LegalLink href="mailto:contact@performiq.ch">contact@performiq.ch</LegalLink>.</p>
    </LegalSection>
    <LegalSection title="Teamdaten, Vertragsende und Kontakt">
      <p>Die <Link href="/datenschutz" className="text-primary underline underline-offset-4">Datenschutzerklärung</Link> beschreibt die Bearbeitung von Konto-, Team- und Spielerdaten. Soweit PerformIQ Team- und Spielerdaten im Auftrag eines Vereins bearbeitet, gilt die Vereinbarung zur Auftragsbearbeitung. Für Export und Löschung sowie Fragen zum Vertragsende wende dich an <LegalLink href="mailto:contact@performiq.ch">contact@performiq.ch</LegalLink>.</p>
      <p>Es gilt Schweizer Recht. Zwingende gesetzliche Rechte und Gerichtsstände bleiben vorbehalten.</p>
    </LegalSection>
  </article></PublicLayout>;
}
