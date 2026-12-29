import Link from 'next/link';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Datenschutz',
  description: 'Datenschutzerklärung der UGC VZ Plattform. Informationen zur Verarbeitung Ihrer personenbezogenen Daten.',
  alternates: {
    canonical: 'https://ugc-vz.de/datenschutz',
  },
};

export default function DatenschutzPage() {
  return (
    <div className="min-h-screen text-ink">
      {/* Header */}

      <div className="container mx-auto px-4 sm:px-8 md:px-16 lg:px-24 py-12">
        <div className="max-w-4xl mx-auto">
          {/* Page Title */}
          <div className="text-center mb-12">
            <div className="mb-5 flex justify-center">
              <Link
                href="/"
                aria-label="UGC VZ Startseite"
                className="inline-flex items-center gap-3 rounded-2xl border border-[#DCE2EA] bg-white px-4 py-2.5 shadow-sm"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/ugcvz-app-icon-1024.png"
                  alt="UGC VZ App-Icon"
                  width={44}
                  height={44}
                  className="h-11 w-11 rounded-xl border border-[#DCE2EA]/70 bg-white object-contain p-0.5"
                />
                <span className="text-left">
                  <span className="block text-base font-extrabold leading-tight text-[#06458F]">UGC VZ</span>
                  <span className="block text-xs font-medium text-[#5C6470]">Privacy Policy · Datenschutz</span>
                </span>
              </Link>
            </div>
            <h1 className="text-4xl sm:text-5xl font-bold mb-4">
              <span className="gradient-text">Datenschutzerklärung</span>
            </h1>
            <p className="text-xl text-ink-soft">
              Transparenz und Schutz Ihrer persönlichen Daten
            </p>
          </div>

          {/* Content */}
          <div className="surface-card rounded-2xl p-8 md:p-12 space-y-12">

            {/* Section 1 */}
            <section>
              <h2 className="text-3xl font-bold mb-6 text-ink">1. Datenschutz auf einen Blick</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Allgemeine Hinweise</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Die folgenden Hinweise geben einen einfachen Überblick darüber, was mit Ihren personenbezogenen Daten passiert,
                    wenn Sie UGC-VZ nutzen. Personenbezogene Daten sind alle Daten, mit denen Sie persönlich identifiziert werden können.
                    Ausführliche Informationen zum Thema Datenschutz entnehmen Sie unserer unter diesem Text aufgeführten Datenschutzerklärung.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Datenerfassung auf UGC-VZ</h3>

                  <div className="space-y-4">
                    <div>
                      <h4 className="text-lg font-medium mb-2 text-ink">Wer ist verantwortlich für die Datenerfassung?</h4>
                      <p className="text-ink-soft">
                        Die Datenverarbeitung auf UGC-VZ erfolgt durch die track by track GmbH.
                        Kontaktdaten finden Sie im Abschnitt &bdquo;Hinweis zur Verantwortlichen Stelle&ldquo;.
                      </p>
                    </div>

                    <div>
                      <h4 className="text-lg font-medium mb-2 text-ink">Wie erfassen wir Ihre Daten?</h4>
                      <p className="text-ink-soft mb-3">
                        Ihre Daten werden zum einen dadurch erhoben, dass Sie uns diese mitteilen:
                      </p>
                      <ul className="text-ink-soft space-y-2 list-disc list-inside ml-4">
                        <li>Creator-Registrierung über unser Anmeldeformular</li>
                        <li>Kontaktformular und Anfragen</li>
                        <li>Portfolio-Uploads und Profilinformationen</li>
                      </ul>
                      <p className="text-ink-soft mt-3">
                        Andere Daten werden automatisch beim Besuch der Website durch unsere IT-Systeme erfasst
                        (z.B. Internetbrowser, Betriebssystem, Uhrzeit des Seitenaufrufs).
                      </p>
                    </div>

                    <div>
                      <h4 className="text-lg font-medium mb-2 text-ink">Wofür nutzen wir Ihre Daten?</h4>
                      <ul className="text-ink-soft space-y-2 list-disc list-inside ml-4">
                        <li>Bereitstellung der UGC-VZ Plattform</li>
                        <li>Vermittlung zwischen Creatorn und Unternehmen</li>
                        <li>Verbesserung unserer Suchalgorithmen</li>
                        <li>Kommunikation über Projektanfragen</li>
                      </ul>
                    </div>

                    <div>
                      <h4 className="text-lg font-medium mb-2 text-ink">Welche Rechte haben Sie?</h4>
                      <p className="text-ink-soft">
                        Sie haben jederzeit das Recht auf unentgeltliche Auskunft über Herkunft, Empfänger und Zweck
                        Ihrer gespeicherten personenbezogenen Daten. Sie haben außerdem ein Recht auf Berichtigung oder
                        Löschung dieser Daten sowie auf Einschränkung der Verarbeitung und Widerruf erteilter Einwilligungen.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2 */}
            <section>
              <h2 className="text-3xl font-bold mb-6 text-ink">2. Hosting und technische Infrastruktur</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Hosting-Anbieter</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Wir hosten UGC-VZ bei professionellen Hosting-Anbietern, die verschiedene Logfiles inklusive
                    Ihrer IP-Adressen erfassen. Die Verwendung erfolgt auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO
                    aufgrund unseres berechtigten Interesses an einer zuverlässigen Darstellung unserer Plattform.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Content Delivery Network (CDN)</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Zur Optimierung der Ladezeiten nutzen wir CDN-Services, die den Datenverkehr zwischen
                    Ihrem Browser und unserer Website analysieren können. Dies dient der sicheren und
                    effizienten Bereitstellung unseres Webangebotes.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 3 */}
            <section>
              <h2 className="text-3xl font-bold mb-6 text-ink">3. Allgemeine Hinweise und Pflichtinformationen</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Hinweis zur verantwortlichen Stelle</h3>
                  <div className="surface-card rounded-lg p-6">
                    <p className="text-ink-soft mb-4">Die verantwortliche Stelle für die Datenverarbeitung auf UGC-VZ ist:</p>
                    <div className="text-ink-soft space-y-2">
                      <p className="font-semibold text-ink">track by track GmbH</p>
                      <p>Schliemannstr. 23</p>
                      <p>10437 Berlin</p>
                      <p className="mt-4">
                        <span className="font-medium">Telefon:</span>{' '}
                        <a href="tel:+4930403665451" className="text-geo-violet hover:text-geo-violet-soft">+49 30 403 665 451</a>
                      </p>
                      <p>
                        <span className="font-medium">E-Mail:</span>{' '}
                        <a href="mailto:hi@ugc-vz.de" className="text-geo-violet hover:text-geo-violet-soft">hi@ugc-vz.de</a>
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Datenschutzbeauftragter</h3>
                  <div className="surface-card rounded-lg p-6">
                    <div className="text-ink-soft space-y-2">
                      <p className="font-semibold text-ink">Jan Kriedner</p>
                      <p>Schliemannstr. 23</p>
                      <p>10437 Berlin</p>
                      <p className="mt-4">
                        <span className="font-medium">Telefon:</span>{' '}
                        <a href="tel:+4930403665451" className="text-geo-violet hover:text-geo-violet-soft">+49 30 403 665 451</a>
                      </p>
                      <p>
                        <span className="font-medium">E-Mail:</span>{' '}
                        <a href="mailto:hi@ugc-vz.de" className="text-geo-violet hover:text-geo-violet-soft">hi@ugc-vz.de</a>
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 4 */}
            <section>
              <h2 className="text-3xl font-bold mb-6 text-ink">4. UGC Creator Datenbank</h2>

              <div className="space-y-6">
                <div className="surface-card rounded-lg p-6">
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Besondere Hinweise für UGC Creator</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Als UGC Creator auf unserer Plattform gelten für Sie besondere Datenschutzbestimmungen
                    bezüglich der Erhebung, Verarbeitung und Weitergabe Ihrer Profildaten.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Datensammlung</h3>
                  <p className="text-ink-soft mb-3">
                    Wir sammeln die Informationen, die Sie aktiv in unserem Registrierungsformular angeben:
                  </p>
                  <ul className="text-ink-soft space-y-2 list-disc list-inside ml-4">
                    <li>Name, Künstlername, Geburtsjahr bzw. Altersgruppe, Region und Kontaktdaten</li>
                    <li>Social Media Profile (Instagram, TikTok, etc.)</li>
                    <li>Portfolio-Beispiele und Arbeitsproben</li>
                    <li>Erfahrungen und Spezialisierungen</li>
                    <li>Technische Ausrüstung und Präferenzen</li>
                    <li>Verfügbarkeit und Preisvorstellungen</li>
                  </ul>
                  <p className="text-ink-soft mt-3">
                    Im aktuellen Registrierungsformular fragen wir keine vollständige Privatanschrift und kein
                    vollständiges Geburtsdatum ab. Öffentliche Profilangaben und private Kontaktdaten werden technisch
                    getrennt gespeichert.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Nutzung Ihrer Daten</h3>
                  <p className="text-ink-soft mb-3">Ihre Daten nutzen wir für folgende Zwecke:</p>
                  <ul className="text-ink-soft space-y-2 list-disc list-inside ml-4">
                    <li>Pflege einer durchsuchbaren UGC Creator Datenbank</li>
                    <li>Kontaktaufnahme bezüglich passender Projekte und Kooperationen</li>
                    <li>Weiterleitung von Anfragen durch Unternehmen</li>
                    <li>Verbesserung unserer Matching-Algorithmen</li>
                    <li>Bereitstellung maßgeschneiderter Angebote</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Datenweitergabe an Unternehmen</h3>
                  <div className="bg-yellow-900/20 rounded-lg p-4 border border-yellow-500/30 mb-4">
                    <p className="text-ink-soft">
                      <strong>Wichtiger Hinweis:</strong> Wir können die von Ihnen angegebenen Profil-, Kontakt-
                      und Social-Media-Daten an Unternehmen weiterleiten, wenn diese eine passende Creator-Anfrage
                      stellen oder bestimmte Creator bewusst für eine Anfrage auswählen.
                    </p>
                  </div>
                  <p className="text-ink-soft mb-3">
                    Die Weitergabe erfolgt nur im Rahmen der Creator-Vermittlung und Projektanbahnung. Unternehmen
                    dürfen die Daten insbesondere nicht für fremde Zwecke, Spam oder den Aufbau eigener Datenbanken nutzen.
                  </p>
                  <ul className="text-ink-soft space-y-2 list-disc list-inside ml-4">
                    <li>Ihre Privatsphäre zu respektieren</li>
                    <li>Die Sicherheit Ihrer Daten zu gewährleisten</li>
                    <li>Ihre Daten nur für den vereinbarten Zweck zu nutzen</li>
                    <li>Ihre Daten nach Projektende zu löschen</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">KI-gestützte Datenverarbeitung</h3>
                  <div className="surface-card rounded-lg p-4">
                    <p className="text-ink-soft mb-3">
                      UGC-VZ setzt KI-Dienste als Assistenzfunktionen ein, um Suchanfragen zu verstehen, öffentliche
                      Creator-Profile semantisch zu sortieren und optionale Eingabehilfen (z. B. Sprach-Transkription
                      und Profil-Autofill) bereitzustellen. Die KI trifft keine verbindliche Entscheidung darüber,
                      ob ein Creator geeignet ist oder einen Auftrag erhält.
                    </p>
                    <ul className="text-ink-soft space-y-2 list-disc list-inside ml-4">
                      <li>Bei der Suche und beim semantischen Matching/Reranking werden Suchanfragen sowie ausschließlich öffentliche Profilangaben verarbeitet.</li>
                      <li>Bei optionalen Assistenzfunktionen (Sprachsuche, Kampagnen-Briefing per Sprache, Profil-Autofill aus Portfolio-Links/PDFs, Auswertung öffentlicher Social-Profile) werden nur die dafür aktiv bereitgestellten bzw. öffentlichen Inhalte verarbeitet.</li>
                      <li>Private Kontaktdaten (insbesondere E-Mail-Adresse, Telefonnummer, Zahlungs- und Steuerdaten) werden nicht an KI-Dienste übermittelt.</li>
                      <li>Als KI-Infrastruktur können OpenRouter (mit angebundenen Sprach- und Embedding-Modellen) sowie OpenAI (z. B. für Sprach-Transkription und Textverarbeitung) eingesetzt werden.</li>
                    </ul>
                  </div>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Zahlungsabwicklung (Stripe Connect), Gutschriften und DAC7-Meldepflicht</h3>
                  <div className="surface-card rounded-lg p-4 space-y-3">
                    <p className="text-ink-soft">
                      Für Marken-Aufladungen (SEPA-Lastschrift, virtuelle DE-IBAN, Kreditkarte inkl. Apple Pay / Google Pay)
                      sowie für die Identitäts-, Bankkonto-Verifizierung (KYC) und Auszahlung an Creator nutzen wir den
                      regulierten Zahlungsdienstleister <strong>Stripe Payments Europe, Ltd.</strong> (1 Grand Canal Street Lower,
                      Grand Canal Dock, Dublin, D02 H978, Irland; ggf. unter Einbindung der Stripe, Inc., USA auf Basis des
                      EU-US Data Privacy Framework bzw. von EU-Standardvertragsklauseln). Dabei werden je nach Vorgang Name,
                      E-Mail-Adresse, Anschrift, Geburtsdatum, Ausweis- und Bankdaten (IBAN) sowie Transaktionsdaten verarbeitet.
                      Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Vertragserfüllung) sowie Art. 6 Abs. 1 lit. c DSGVO
                      (gesetzliche Geldwäsche- und KYC-Pflichten).
                    </p>
                    <p className="text-ink-soft">
                      Zur Ausstellung steuerkonformer Gutschriften (§ 14 Abs. 2 UStG) und zur Erfüllung gesetzlicher
                      steuerlicher Meldepflichten nach dem Plattformen-Steuertransparenzgesetz (<strong>PStTG / EU-Richtlinie DAC7</strong>)
                      speichern wir – strikt getrennt vom öffentlichen Creator-Verzeichnis – rechtlichen Namen bzw. Firma,
                      Anschrift, Ansässigkeitsland, Geburtsdatum (DE/AT), steuerliche Identifikationsnummer bzw. Steuernummer,
                      USt-IdNr./UID oder EU-Kleinunternehmer-ID (<code>-EX</code>), die Zustimmung zum Gutschriftverfahren sowie
                      ausgezahlte Vergütungen. Bei in der EU ansässigen Creatorn übermitteln wir bei Überschreiten der gesetzlichen
                      Schwellenwerte die vorgeschriebenen Meldedaten an das Bundeszentralamt für Steuern (BZSt). Rechtsgrundlage
                      ist Art. 6 Abs. 1 lit. b und lit. c DSGVO. Diese Zahlungs- und Steuerdaten werden niemals öffentlich angezeigt
                      und niemals an KI-Dienste übermittelt.
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Eingesetzte Dienstleister</h3>
                  <p className="text-ink-soft mb-3">
                    Für Betrieb, Formulare, Datenhaltung, Zahlungsabwicklung, Benachrichtigungen und Kommunikation können
                    insbesondere folgende Dienstleister eingesetzt werden:
                  </p>
                  <ul className="text-ink-soft space-y-2 list-disc list-inside ml-4">
                    <li>Vercel für Hosting und technische Auslieferung der Website</li>
                    <li>Neon für die PostgreSQL-Datenbank und getrennte Speicherung von Profil-, Kontakt-, Zahlungs- und Steuerdaten</li>
                    <li>Stripe Payments Europe, Ltd. (Stripe Connect) für Marken-Zahlungen, KYC-Verifizierung und Creator-Auszahlungen</li>
                    <li>Resend für Bestätigungs-, Anfrage-, Gutschrift- und transaktionale E-Mails an Creator und Unternehmen</li>
                    <li>Google Sheets als geschützte Arbeitsansicht für berechtigte Mitarbeitende</li>
                    <li>Slack für interne Benachrichtigungen und Mitschnitte von Anfragen</li>
                    <li>OpenRouter und/oder OpenAI für KI-gestützte Such-, Analyse-, Autofill- und Sprach-Transkriptionsfunktionen</li>
                    <li>Plausible Analytics über analytics.polymarkt.de für die datenschutzfreundliche Reichweitenmessung</li>
                  </ul>
                  <div className="surface-card rounded-lg p-4 mt-5">
                    <p className="text-ink-soft mb-3">
                      Plausible Analytics erfasst ausschließlich zusammengefasste Nutzungsstatistiken. Dabei werden
                      keine Analyse-Cookies, dauerhaften Identifikatoren oder geräteübergreifenden Besucherprofile
                      verwendet. Die Messdaten werden weder für Werbung noch für individuelles Tracking eingesetzt.
                    </p>
                    <p className="text-ink-soft">
                      Bei US-amerikanischen Dienstleistern kann eine Verarbeitung in den USA stattfinden. Soweit
                      erforderlich, stützt sich die Übermittlung auf einen Angemessenheitsbeschluss, eine gültige
                      Zertifizierung des Empfängers oder geeignete Garantien wie EU-Standardvertragsklauseln.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 5 */}
            <section>
              <h2 className="text-3xl font-bold mb-6 text-ink">5. Ihre Rechte als Betroffener</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Auskunft, Berichtigung und Löschung</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Sie haben jederzeit das Recht auf unentgeltliche Auskunft über Ihre gespeicherten personenbezogenen Daten,
                    deren Herkunft und Empfänger sowie den Zweck der Datenverarbeitung. Außerdem haben Sie ein Recht auf
                    Berichtigung oder Löschung dieser Daten. Creator können ihr Konto zudem jederzeit selbstständig unter{' '}
                    <a href="/konto/loeschen" className="text-[#06458F] underline underline-offset-2">
                      ugc-vz.de/konto/loeschen
                    </a>{' '}
                    löschen (gesetzlich aufbewahrungspflichtige Abrechnungs- und Steuerbelege nach § 147 AO / § 257 HGB
                    bleiben im Falle bestehender Auszahlungen oder Gutschriften anonymisiert archiviert).
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Widerruf Ihrer Einwilligung</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Sie können eine bereits erteilte Einwilligung zur Datenverarbeitung jederzeit widerrufen.
                    Die Rechtmäßigkeit der bis zum Widerruf erfolgten Datenverarbeitung bleibt davon unberührt.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Widerspruchsrecht</h3>
                  <div className="bg-red-900/20 rounded-lg p-4 border border-red-500/30">
                    <p className="text-ink-soft font-medium mb-2">WICHTIGER HINWEIS:</p>
                    <p className="text-ink-soft">
                      Sie haben jederzeit das Recht, aus Gründen Ihrer besonderen Situation gegen die Verarbeitung
                      Ihrer personenbezogenen Daten Widerspruch einzulegen. Dies gilt auch für ein auf diese
                      Bestimmungen gestütztes Profiling.
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Beschwerderecht</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Im Falle von Verstößen gegen die DSGVO steht Ihnen ein Beschwerderecht bei einer Aufsichtsbehörde zu,
                    insbesondere in dem Mitgliedstaat Ihres gewöhnlichen Aufenthalts oder des Orts des mutmaßlichen Verstoßes.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 6 */}
            <section>
              <h2 className="text-3xl font-bold mb-6 text-ink">6. Speicherdauer und Löschung</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Allgemeine Speicherdauer</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Ihre personenbezogenen Daten verbleiben bei uns, bis der Zweck für die Datenverarbeitung entfällt.
                    Bei einem berechtigten Löschersuchen oder Widerruf der Einwilligung werden Ihre Daten gelöscht,
                    sofern keine gesetzlichen Aufbewahrungspflichten bestehen. Abrechnungs-, Rechnungs-, Gutschrift-,
                    Zahlungs- und DAC7-Steuerdaten unterliegen handels- und steuerrechtlichen Aufbewahrungsfristen
                    (in der Regel 8 bzw. 10 Jahre gemäß § 147 AO, § 257 HGB und PStTG) und werden erst nach Ablauf dieser
                    Fristen gelöscht.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Creator-Profile</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Creator-Profile werden binnen 30 Tagen nach Ihrer Löschungsanfrage vollständig entfernt.
                    Sie können jederzeit die Löschung Ihres Profils über unser Kontaktformular beantragen.
                    Alternativ genügt eine E-Mail an hi@ugc-vz.de mit dem Hinweis, welches Profil gelöscht,
                    korrigiert oder für Brand-Anfragen deaktiviert werden soll.
                  </p>
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-4 text-geo-violet">Automatische Löschung</h3>
                  <p className="text-ink-soft leading-relaxed">
                    Inaktive Creator-Profile werden nach 24 Monaten ohne Aktivität automatisch zur Löschung vorgemerkt
                    und nach weiteren 30 Tagen endgültig entfernt, sofern keine anderweitige Vereinbarung besteht.
                  </p>
                </div>
              </div>
            </section>


            {/* Section 7 */}
            <section>
              <h2 className="text-3xl font-bold mb-6 text-ink">7. Anonymes Suchprotokoll</h2>

              <div className="space-y-6">
                <p className="text-ink-soft leading-relaxed">
                  Wenn Sie über die Website oder über einen KI-Agenten (z. B. per MCP oder A2A) nach Creatorn suchen,
                  speichern wir den Suchtext, die Anzahl der Treffer und die Herkunft der Suche (Website oder Agent).
                  Wir speichern dabei keine IP-Adresse und keine Kennung, ein Rückschluss auf Sie ist uns nicht möglich.
                  E-Mail-Adressen, Telefonnummern, Links und @-Namen im Suchtext entfernen wir vor dem Speichern automatisch, soweit
                  wir sie erkennen. Der Text wird auf 200 Zeichen gekürzt. Bitte geben Sie in Suchfeldern keine personenbezogenen Daten ein.
                </p>
                <p className="text-ink-soft leading-relaxed">
                  Zweck ist die Verbesserung des Verzeichnisses: Wir sehen, welche Themen gesucht werden und wo es keine
                  passenden Creator gibt. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der
                  Weiterentwicklung unseres Angebots). Die Einträge werden nach 90 Tagen automatisch gelöscht.
                </p>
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
