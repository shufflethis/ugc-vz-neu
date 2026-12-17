'use client';

import { Lightbulb, ClipboardList, Wallet, AlertTriangle } from 'lucide-react';

import Link from 'next/link';

export default function AGBPage() {
  return (
    <div className="min-h-screen text-ink">
      {/* Header */}

      <div className="container mx-auto px-4 sm:px-8 md:px-16 lg:px-24 py-12">
        <div className="max-w-5xl mx-auto">
          {/* Page Title */}
          <div className="text-center mb-12">
            <h1 className="text-4xl sm:text-5xl font-bold mb-4">
              <span className="gradient-text">Allgemeine Geschäftsbedingungen</span>
            </h1>
            <p className="text-xl text-ink-soft">
              Transparente Regelungen für eine faire Community
            </p>
          </div>

          {/* Das Wichtigste in Kürze */}
          <div className="surface-card rounded-2xl p-6 md:p-8 mb-12">
            <h2 className="text-2xl font-bold mb-4 flex items-center gap-3">
              <Lightbulb className="w-6 h-6 shrink-0" strokeWidth={1.5} aria-hidden="true" />Das Wichtigste in Kürze
            </h2>
            <p className="text-ink-soft text-lg leading-relaxed">
              Für Creator ist und bleibt UGC VZ dauerhaft kostenlos (0 % Plattformgebühr). Für Unternehmen gibt es kein Monatsabo:
              Kampagnenbudgets und Zahlungen laufen zentral über UGC VZ. Im Marken-Budget ist eine Servicegebühr von 15 % enthalten
              (wie auf <Link href="/preise" className="underline hover:text-geo-violet">ugc-vz.de/preise</Link> beschrieben);
              nach bestandener Beitragsprüfung zahlt UGC VZ die Creator direkt aus.
            </p>
          </div>

          {/* Inhaltsverzeichnis */}
          <div className="surface-card rounded-2xl p-6 md:p-8 mb-12">
            <h2 className="text-2xl font-bold mb-6 flex items-center gap-3 text-ink">
              <ClipboardList className="w-6 h-6 shrink-0" strokeWidth={1.5} aria-hidden="true" />Inhaltsverzeichnis
            </h2>
            <div className="grid md:grid-cols-2 gap-3">
              {[
                "Geltungsbereich & Begriffe",
                "Leistungsumfang, Gebühren & Abrechnung",
                "Registrierung & Profile",
                "Haftung & Verantwortung",
                "Datenschutz & KI-Tools",
                "Optionale Services",
                "Urheberrechte",
                "Änderungen & Kündigung",
                "Technische Verfügbarkeit",
                "Maschinelle Nutzung",
                "Schlussbestimmungen"
              ].map((item, index) => (
                <div key={index} className="flex items-center text-ink-soft">
                  <span className="text-geo-violet font-bold mr-3">{index + 1}</span>
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Content Sections */}
          <div className="space-y-12">

            {/* Section 1 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">1. GELTUNGSBEREICH UND BEGRIFFSBESTIMMUNGEN</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">1.1 Geltungsbereich</h3>
                  <p className="text-ink-soft">
                    Diese Allgemeinen Geschäftsbedingungen gelten für die Nutzung der Plattform UGC VZ,
                    die von der track by track GmbH / famefact (&bdquo;Betreiber&ldquo;) betrieben wird.
                    Sie gelten für die Nutzung über die Website ebenso wie für den maschinellen Zugriff
                    über die bereitgestellten Schnittstellen (siehe Ziffer 10).
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">1.2 Begriffsbestimmungen</h3>
                  <ul className="text-ink-soft space-y-2">
                    <li><strong>UGC VZ:</strong> Die Online-Plattform mit Creator-Verzeichnis und Kampagnenabwicklung für UGC Creator und Unternehmen</li>
                    <li><strong>Creator:</strong> Personen, die User Generated Content erstellen und sich auf der Plattform registrieren</li>
                    <li><strong>Unternehmen:</strong> Firmen und Marken, die über UGC VZ Creator suchen oder Kampagnen beauftragen</li>
                    <li><strong>Marken-Konto:</strong> Der geschützte Bereich für Unternehmen zum Anlegen, Steuern, Prüfen und Abrechnen von Kampagnen</li>
                    <li><strong>Nutzer:</strong> Alle Personen, die die Plattform verwenden (Creator und Unternehmen)</li>
                    <li><strong>Vermittlung:</strong> Die Bereitstellung von Kontaktmöglichkeiten und Einladungen zwischen Creatorn und Unternehmen</li>
                    <li><strong>Schnittstelle:</strong> Maschinenlesbare Zugänge zum Verzeichnis, insbesondere der MCP-Server, die REST-API und die Agent-Discovery-Dokumente</li>
                    <li><strong>Agent:</strong> Software, die eine Schnittstelle selbsttätig aufruft, etwa ein KI-Assistent im Auftrag eines Unternehmens</li>
                  </ul>
                </div>
              </div>
            </section>

            {/* Section 2 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">2. LEISTUNGSUMFANG, GEBÜHREN UND ZAHLUNGSABWICKLUNG</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">2.1 Grundleistungen</h3>
                  <p className="text-ink-soft mb-3">UGC VZ bietet Creatorn und Unternehmen folgende Leistungen an:</p>
                  <ul className="text-ink-soft space-y-2 list-disc list-inside">
                    <li>Kostenlose Registrierung und Profilerstellung für UGC Creator</li>
                    <li>Durchsuchen des Creator-Verzeichnisses für Unternehmen ohne Monatsabo</li>
                    <li>Anlegen, Steuern und Prüfen von Kampagnen im Marken-Konto (z. B. Einzelvideos zum Festpreis, View-Kampagnen mit Budget-Obergrenze oder Retainer)</li>
                    <li>Zentrale Zahlungsabwicklung für Kampagnenbudgets und Auszahlung an Creator nach Beitragsprüfung</li>
                    <li>Bereitstellung von Kontaktmöglichkeiten sowie optionale Agentur-Angebote bei Interesse</li>
                  </ul>
                </div>

                <div className="surface-card rounded-lg p-4">
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet flex items-center gap-2">
                    <Wallet className="w-5 h-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />2.2 Gebühren und Konditionen
                  </h3>
                  <p className="text-ink-soft mb-3">
                    Für <strong>Creator</strong> ist die Nutzung von UGC VZ dauerhaft kostenlos. Es fallen 0 % Plattformgebühr an;
                    die vereinbarte Creator-Vergütung wird ohne Plattformabzug ausgezahlt.
                  </p>
                  <p className="text-ink-soft">
                    Für <strong>Unternehmen</strong> gibt es kein Monatsabo und keine laufende Grundgebühr. Bei Kampagnen über UGC VZ
                    legen Unternehmen ein festes Kampagnenbudget fest. Im Budget ist eine Servicegebühr von 15 % für Betrieb,
                    Beitragsprüfung und Zahlungsabwicklung enthalten (85 % stehen für die Creator-Vergütung zur Verfügung),
                    sofern für Sonderbranchen oder individuelle Pakete nichts Abweichendes vereinbart wird. Einzahlungen per
                    SEPA-Überweisung sind kostenfrei; bei Kartenzahlung gelten die auf{' '}
                    <Link href="/preise" className="underline hover:text-geo-violet">ugc-vz.de/preise</Link> ausgewiesenen Zahlungsanbietergebühren.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">2.3 Zahlungsabwicklung und Rolle von UGC VZ</h3>
                  <p className="text-ink-soft mb-3">
                    Bei Kampagnen über das Marken-Konto läuft die Zahlungsabwicklung zentral über UGC VZ: Unternehmen zahlen
                    das festgelegte Kampagnenbudget an UGC VZ ein. Nach Einreichung und Prüfung der Beiträge gegen das
                    Briefing bzw. die Kampagnen-Checkliste zahlt UGC VZ die Creator aus. Nicht verbrauchtes Budget verbleibt
                    im Marken-Konto oder wird nach den jeweiligen Abrechnungsbedingungen erstattet.
                  </p>
                  <p className="text-ink-soft">
                    Soweit Unternehmen und Creator außerhalb einer über UGC VZ abgewickelten Kampagne unmittelbare
                    Vereinbarungen treffen, fungiert UGC VZ insoweit als Vermittlungsplattform; Verträge, Leistungsumfang
                    und Zahlungen erfolgen in diesem Fall direkt zwischen den Parteien.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 3 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">3. REGISTRIERUNG UND PROFILE</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">3.1 Creator-Profile</h3>
                  <p className="text-ink-soft mb-3">Creator können folgende Informationen hinterlegen:</p>
                  <ul className="text-ink-soft space-y-2 list-disc list-inside">
                    <li>Portfolio-Beispiele und Arbeitsproben</li>
                    <li>Kontaktdaten (Instagram, TikTok, E-Mail etc.)</li>
                    <li>Beschreibung ihrer Arbeitsweise und Spezialisierung</li>
                    <li>Präferenzen bezüglich Zusammenarbeiten</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">3.2 Datennutzung für Optimierung</h3>
                  <p className="text-ink-soft">
                    Die hinterlegten Portfolio-Daten können zur Optimierung des Matching-Prozesses und zur Verbesserung
                    unserer Suchalgorithmen verwendet werden. KI-gestützte Funktionen dienen als Such- und Sortierhilfe;
                    eine verbindliche Entscheidung über Aufträge oder Eignung von Creatorn findet nicht automatisiert statt.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">3.3 Kontaktaufnahme und Einladungen</h3>
                  <p className="text-ink-soft">
                    Unternehmen können Creator im Marken-Konto direkt zu Kampagnen einladen oder nach einer konkreten Anfrage
                    Kontaktmöglichkeiten (z. B. E-Mail oder Social-Media-Kanäle) zur Kommunikation erhalten.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 4 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">4. HAFTUNG UND VERANTWORTUNG</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">4.1 Haftungsbegrenzung</h3>
                  <p className="text-ink-soft mb-3">Der Betreiber haftet im Rahmen der gesetzlichen Grenzen insbesondere nicht für:</p>
                  <ul className="text-ink-soft space-y-2 list-disc list-inside">
                    <li>Die Vollständigkeit oder inhaltliche Richtigkeit von Selbstangaben in Creator-Profilen</li>
                    <li>Verfügbarkeit, Reichweitenentwicklung oder Änderungen durch externe Plattformen (z. B. TikTok, Instagram, YouTube, LinkedIn)</li>
                    <li>Direkte Vertragsverhandlungen, Zusatzabsprachen und Zahlungsabwicklungen, die außerhalb des Marken-Kontos erfolgen</li>
                    <li>Streitigkeiten aus eigenständigen Geschäftsbeziehungen außerhalb der über UGC VZ abgewickelten Kampagnen</li>
                    <li>Schäden aus einer vertragswidrigen Nutzung bereitgestellter Kontaktdaten</li>
                  </ul>
                </div>

                <div className="bg-yellow-900/20 rounded-lg p-4 border border-yellow-500/30">
                  <h3 className="text-xl font-semibold mb-3 text-yellow-400 flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />4.2 Eigenverantwortung
                  </h3>
                  <p className="text-ink-soft">
                    Unternehmen sind für die Rechtmäßigkeit ihrer Kampagnen-Briefings, Produktangaben und Nutzungsrechtsvorgaben
                    verantwortlich; Creator sind für die eigenständige Erstellung, Rechteklärung sowie etwaige steuer- und
                    werberechtliche Pflichten ihrer Beiträge verantwortlich. Bei Kampagnen im Marken-Konto wickelt UGC VZ
                    die Zahlungsströme und die vereinbarte Beitragsprüfung nach Ziffer 2 ab; außerhalb des Marken-Kontos
                    handeln alle Parteien vollständig in eigener Verantwortung.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">4.3 Meldung von Missbrauch</h3>
                  <p className="text-ink-soft">
                    Nutzer können Missbrauch oder problematische Profile über die bereitgestellten Kontaktkanäle melden.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 5 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">5. DATENSCHUTZ UND DATENVERARBEITUNG</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">5.1 Datenverarbeitung</h3>
                  <p className="text-ink-soft">
                    Die Verarbeitung personenbezogener Daten erfolgt gemäß unserer Datenschutzerklärung
                    und den Bestimmungen der DSGVO.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">5.2 KI-Tools</h3>
                  <p className="text-ink-soft">
                    Zur Optimierung der Plattform und des Matching-Prozesses setzt UGC VZ KI-Dienste als
                    Assistenzfunktionen ein. Dazu gehören insbesondere die Interpretation und semantische Sortierung
                    von Suchanfragen, das optionale Auslesen bereitgestellter Portfolio-Links oder PDF-Dateien
                    (Profil-Autofill), die Auswertung öffentlicher Social-Media-Angaben sowie optionale
                    Sprach-Transkriptionen für Suche, Kampagnen-Briefings und Creator-Steckbriefe.
                  </p>
                </div>

                <div className="surface-card rounded-lg p-4">
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet flex items-center">
                    Datenschutz und KI-Transparenz
                  </h3>
                  <p className="text-ink-soft">
                    An KI-Dienste werden ausschließlich die für die jeweilige Funktion erforderlichen Eingaben bzw.
                    öffentlichen Profilangaben übermittelt, niemals private Kontaktdaten (E-Mail-Adressen,
                    Telefonnummern, Auszahlungs- oder Steuerdaten). Es findet keine automatisierte verbindliche
                    Entscheidung über Aufträge oder Vergütungen statt; die Auswahl und Freigabe liegt stets bei den
                    beteiligten Unternehmen und Creatorn.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 6 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">6. OPTIONALE AGENTUR-SERVICES</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">6.1 Freiwillige Angebote</h3>
                  <p className="text-ink-soft">
                    Bei Interesse können optional Angebote der famefact-Agentur in Vermittlungs-E-Mails enthalten sein.
                    Die Inanspruchnahme ist vollständig freiwillig.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">6.2 Keine Verpflichtung</h3>
                  <p className="text-ink-soft">
                    Weder Creator noch Unternehmen sind verpflichtet, Agentur-Services zu nutzen.
                    Die Plattform funktioniert vollständig unabhängig davon.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 7 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">7. URHEBERRECHTE UND NUTZUNGSRECHTE</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">7.1 Creator-Inhalte</h3>
                  <p className="text-ink-soft">
                    Creator behalten alle Rechte an ihren eingestellten Inhalten. Mit der Hinterlegung erteilen sie UGC VZ
                    das Recht zur Darstellung auf der Plattform.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">7.2 Plattform-Nutzung</h3>
                  <p className="text-ink-soft">
                    Der Betreiber darf anonymisierte Erfolgsbeispiele und Statistiken für Marketing-Zwecke verwenden,
                    ohne persönliche Daten preiszugeben.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">7.3 Authentische Inhalte und KI-Transparenz (EU AI Act Art. 50)</h3>
                  <p className="text-ink-soft">
                    UGC VZ ist ein Verzeichnis für reale Creator ohne KI-Avatare. Creator sichern zu, dass hinterlegte
                    Profile, Arbeitsproben und im Rahmen von Kampagnen eingereichte Beiträge von ihnen als echten
                    Personen stammen und keine nicht offengelegten KI-Avatare, Deepfakes oder synthetischen
                    Stimmen- bzw. Bildmanipulationen enthalten. Werden ausnahmsweise KI-generierte oder KI-manipulierte
                    Elemente eingesetzt, sind diese gegenüber dem Unternehmen vorab transparent anzugeben; gesetzliche
                    Kennzeichnungspflichten (insbesondere nach Art. 50 Abs. 4 EU-KI-Verordnung sowie werberechtliche
                    Kennzeichnungspflichten) liegen in der Verantwortung der jeweiligen Creator und Unternehmen.
                    Kampagnen-Beiträge werden über UGC VZ ausschließlich als externe Links eingereicht; der Betreiber
                    hostet, transkodiert oder verändert keine Kampagnen-Videodateien.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 8 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">8. ÄNDERUNGEN UND KÜNDIGUNG</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">8.1 AGB-Änderungen</h3>
                  <p className="text-ink-soft">
                    Änderungen dieser AGB werden den Nutzern per E-Mail mitgeteilt. Widerspruch ist binnen 30 Tagen möglich.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">8.2 Account-Löschung</h3>
                  <p className="text-ink-soft">
                    Nutzer können jederzeit die Löschung ihres Profils beantragen. Creator-Profile werden binnen 30 Tagen vollständig entfernt.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 9 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">9. TECHNISCHE VERFÜGBARKEIT</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">9.1 Verfügbarkeit</h3>
                  <p className="text-ink-soft">
                    Der Betreiber strebt eine hohe Verfügbarkeit der Plattform an, übernimmt jedoch keine Garantie
                    für ununterbrochene Erreichbarkeit.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">9.2 Wartungsarbeiten</h3>
                  <p className="text-ink-soft">
                    Geplante Wartungsarbeiten werden nach Möglichkeit vorab angekündigt.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 10 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">10. MASCHINELLE NUTZUNG (API, MCP UND KI-AGENTEN)</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">10.1 Geltung ohne Registrierung</h3>
                  <p className="text-ink-soft">
                    Die Schnittstellen sind bewusst ohne API-Schlüssel und ohne Registrierung nutzbar. Wer sie
                    abruft, erkennt diese AGB in der zum Zeitpunkt des Abrufs unter ugc-vz.de/agb veröffentlichten
                    Fassung an. Eine gesonderte Mitteilung von Änderungen nach Ziffer 8.1 ist bei
                    registrierungsfreiem Zugriff technisch nicht möglich; maßgeblich ist deshalb allein die dort
                    veröffentlichte Fassung. Verantwortlich für einen Abruf ist stets die natürliche oder
                    juristische Person, die den Agenten oder die Anwendung betreibt, nicht das eingesetzte
                    Sprachmodell.
                  </p>
                </div>

                <div className="bg-yellow-900/20 rounded-lg p-4 border border-yellow-500/30">
                  <h3 className="text-xl font-semibold mb-3 text-yellow-400 flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />10.2 Kontaktanfragen über die Schnittstelle
                  </h3>
                  <p className="text-ink-soft">
                    Eine Kontaktanfrage über die Schnittstelle (&bdquo;request_outreach&ldquo;) löst einen echten
                    E-Mail-Versand aus und ist kein Testendpunkt. Sie ist ausschließlich für ernsthafte, eigene
                    Anfragen zulässig. Name und E-Mail-Adresse müssen zutreffen und dem anfragenden Unternehmen
                    gehören. Untersagt sind automatisierte Massenanfragen, Anfragen ohne konkretes Projekt sowie
                    Testaufrufe gegen den Produktivbetrieb. Wer einen Agenten betreibt, haftet für die von diesem
                    ausgelösten Anfragen wie für eigene.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">10.3 Zweckbindung der übermittelten Kontaktdaten</h3>
                  <p className="text-ink-soft">
                    Kontaktdaten, die nach einer Anfrage übermittelt werden, dürfen ausschließlich für genau diese
                    Anfrage verwendet werden. Untersagt sind insbesondere die Aufnahme in Newsletter- oder
                    Werbeverteiler, der Aufbau eigener Creator-Datenbanken, die Weitergabe an Dritte sowie jede
                    Verwendung als Trainingsdaten.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">10.4 Schutz des Verzeichnisses</h3>
                  <p className="text-ink-soft">
                    Das Verzeichnis ist als Datenbank nach §§ 87a ff. UrhG geschützt. Die systematische
                    Vervielfältigung oder Weiterverwendung wesentlicher Teile (auch durch wiederholte Abrufe
                    für sich genommen unwesentlicher Teile) ist untersagt, ebenso der Aufbau eines
                    konkurrierenden Verzeichnisses aus diesen Daten. Der quelloffene Client-Code steht unter
                    MIT-Lizenz; die Verzeichnisdaten selbst sind davon ausdrücklich nicht erfasst.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">10.5 Verfügbarkeit, Begrenzung und Sperrung</h3>
                  <p className="text-ink-soft">
                    Für die Schnittstellen gilt Ziffer 9 entsprechend. Ein Anspruch auf Bestand, Umfang oder
                    unveränderte Form einzelner Endpunkte besteht nicht; sie können jederzeit geändert oder
                    eingestellt werden. Der Betreiber darf Abrufe zur Sicherung des Betriebs begrenzen und einzelne
                    Clients bei Verstößen gegen diese Ziffer 10 ohne Vorankündigung sperren.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 11 */}
            <section className="surface-card rounded-2xl p-6 md:p-8">
              <h2 className="text-2xl font-bold mb-6 text-ink">11. SCHLUSSBESTIMMUNGEN</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">11.1 Anwendbares Recht</h3>
                  <p className="text-ink-soft">
                    Es gilt das Recht der Bundesrepublik Deutschland.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">11.2 Gerichtsstand</h3>
                  <p className="text-ink-soft">
                    Gerichtsstand ist Berlin.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-3 text-geo-violet">11.3 Salvatorische Klausel</h3>
                  <p className="text-ink-soft">
                    Sollten einzelne Bestimmungen unwirksam sein, bleiben die übrigen Bestimmungen davon unberührt.
                  </p>
                </div>
              </div>
            </section>

          </div>

          {/* Back to Home Button */}
          <div className="text-center mt-12">
            <Link
              href="/"
              className="bg-geo-violet hover:bg-geo-violet-soft text-white font-semibold py-3 px-8 rounded-lg transition-all transform hover:scale-105 inline-flex items-center"
            >
              <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Zurück zur Startseite
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
