# Google Play Store Release Guide — UGC VZ Creator App (Android TWA)

Die Android-App für den Google Play Store nutzt **Trusted Web Activity (TWA)** auf Basis der mobilen Creator-App unter `/konto/app` (`de.ugcvz.creator`). Die bestehende Desktop-Route `/konto` bleibt für die laufenden TikTok- und Meta-App-Reviews vollständig unverändert.

---

## 1. Was im Repo bereits fertig eingebaut ist

- **Mobile Creator-App-Shell (`/konto/app`):** Eigene Bottom-Navigation (Kampagnen, Auszahlung, Kanäle, Profil), ohne Marketing-Header/Footer und ohne Brand-Checkout-Links (Google Play Billing-konform).
- **Android Share Target:** Creator können aus TikTok, Instagram oder YouTube direkt **Teilen → UGC VZ Creator** wählen — der Link landet vorausgefüllt im Clip-Einreichen-Formular.
- **Korrekturhinweise der Marke (`reviewNote`):** Werden sowohl in `/konto/app` als auch in `/konto/kampagnen` sichtbar angezeigt.
- **Play-Store-Pflicht „Konto löschen“ (`/konto/loeschen` + API `/api/creator/account/delete`):**
  - Ohne Finanzdaten: sofortige Voll-Löschung.
  - Mit Gutschriften, Auszahlungen, Settlements oder Affiliate-Conversions: sofortige Anonymisierung + dauerhafte Sperrung (`status = 'archived'`, Kontakt-/Social-/OAuth-Daten gelöscht), unter Erhalt der nach § 147 AO / § 257 HGB 10 Jahre aufbewahrungspflichtigen Belege.
- **Minimaler Service Worker (`/konto/sw.js`) & Offline-Seite (`/konto/offline`):** Cacht nur die Offline-Seite und statische Icons (niemals authentifizierte API-Daten).
- **Digital Asset Links (`/.well-known/assetlinks.json`):** Dynamisch gesteuert über Vercel Env Vars (`ANDROID_APP_PACKAGE_NAME`, `ANDROID_ASSETLINKS_SHA256_FINGERPRINTS`).

---

## 2. Voraussetzung vor dem Android-Build

1. Änderungen aus diesem Branch (`feat/play-store-creator-app`) nach Review auf `main` mergen und auf `https://ugc-vz.de` live deployen.
2. Live prüfen:
   - `https://ugc-vz.de/konto/app` lädt ohne Website-Header/Footer.
   - `https://ugc-vz.de/konto/manifest.webmanifest` liefert `200 OK` + JSON.
   - `https://ugc-vz.de/konto/loeschen` lädt öffentlich.
   - `https://ugc-vz.de/.well-known/assetlinks.json` liefert `200 OK` (`[]` solange noch kein Fingerprint gesetzt ist).

---

## 3. Android App Bundle (`.aab`) mit Bubblewrap bauen

Auf einem Rechner mit Node.js 20+ (z. B. MacBook; Bubblewrap lädt JDK & Android SDK beim ersten Lauf automatisch):

```bash
cd android-twa
npx @bubblewrap/cli update
npx @bubblewrap/cli build
```

> **Wichtig:** Beim ersten Build erzeugt Bubblewrap die Signaturdatei `android.keystore`.
> - **`android.keystore` und das Keystore-Passwort NIEMALS in Git committen!** Sicher im Passwortmanager / verschlüsselten Backup ablegen.
> - Aus dem Ergebnis entsteht `app-release-bundle.aab` (für Google Play Console) sowie `app-release-signed.apk` (zum direkten Test auf einem Android-Gerät).

---

## 4. Digital Asset Links (SHA-256 Fingerprints) aktivieren — Pflicht gegen Browser-Adressleiste!

Ohne gültige `assetlinks.json` zeigt die App in Android oben eine Chrome-Adressleiste an.

1. **Upload-Key-Fingerprint** (lokal aus `android.keystore` für interne APK-Tests):
   ```bash
   npx @bubblewrap/cli fingerprint list
   ```
2. **Google Play App Signing Fingerprint** (entscheidend für Nutzer aus dem Play Store!):
   - In der Google Play Console → App auswählen → **Testen und veröffentlichen → Einrichtung → App-Signatur**
   - Dort **SHA-256-Zertifikat-Fingerabdruck** des *App-Signaturschlüssels* kopieren.
3. Beide SHA-256-Fingerabdrücke (kommagetrennt) in **Vercel → Project `ugc-vz` → Settings → Environment Variables (Production)** setzen:
   - `ANDROID_APP_PACKAGE_NAME` = `de.ugcvz.creator`
   - `ANDROID_ASSETLINKS_SHA256_FINGERPRINTS` = `<PLAY_APP_SIGNING_SHA256>,<UPLOAD_KEY_SHA256>`
4. Einmal redeployen und prüfen:
   ```bash
   curl -s https://ugc-vz.de/.well-known/assetlinks.json
   ```
   Muss `package_name: "de.ugcvz.creator"` und beide SHA-256-Fingerprints enthalten.

---

## 5. Google Play Console — Pflichtangaben (Copy-Paste)

Developer Console: `https://play.google.com/console/u/0/developers/4641642331600180650/account/public-details`

| Feld in Google Play Console | Wert |
| --- | --- |
| **App-Name** | `UGC VZ Creator` |
| **Package ID** | `de.ugcvz.creator` |
| **Datenschutzerklärung (Privacy Policy URL)** | `https://ugc-vz.de/datenschutz` |
| **URL zum Löschen des Kontos (Account Deletion URL)** | `https://ugc-vz.de/konto/loeschen` |
| **Support-E-Mail** | `hi@ugc-vz.de` |
| **Website** | `https://ugc-vz.de` |
| **Kategorie** | `Wirtschaft` (Business) oder `Soziale Netzwerke` |
| **Zielgruppe** | 18+ (Creator-Verträge / Vergütung / DAC7) |
| **In-App-Käufe / Play Billing** | **Nein** (Creator zahlen nichts; Stripe Connect dient ausschließlich Auszahlungen *an* Creator) |

### App-Zugriff für Google Play Reviewer (Test-Login)
UGC VZ unterstützt bereits einen festen 6-stelligen Review-OTP über Vercel Env Vars (`APP_REVIEW_TEST_EMAIL` + `APP_REVIEW_TEST_OTP`, siehe `.env.example` und `app/lib/app-review-auth.ts`):
1. In Vercel Production sicherstellen, dass ein Test-Creator-Konto existiert und `APP_REVIEW_TEST_EMAIL` + `APP_REVIEW_TEST_OTP` für den Review-Zeitraum gesetzt sind.
2. In Play Console → **App-Inhalte → App-Zugriff → Anweisungen hinzufügen**:
   - **E-Mail:** `<APP_REVIEW_TEST_EMAIL>`
   - **Code:** `<APP_REVIEW_TEST_OTP>`
   - **Anweisung (EN/DE):**
     > Open the app, enter the reviewer email address, tap "Anmeldecode anfordern", then enter the 6-digit code provided above. No email inbox access is needed for this test account. All tabs (Kampagnen, Auszahlung, Kanäle, Profil, and Konto löschen) are accessible immediately.
3. Nach Freigabe im Play Store (und Abschluss von TikTok/Meta Reviews) `APP_REVIEW_TEST_EMAIL` / `APP_REVIEW_TEST_OTP` wieder entfernen.

### Datensicherheit (Data Safety) — Kurzübersicht
- **Erhobene Daten:** Name, E-Mail-Adresse, optionale Profil-/Steuerdaten (bei Auszahlung über Stripe Connect), eingereichte Social-Media-Video-Links.
- **Zweck:** App-Funktionalität, Kontoverwaltung, Kampagnenabwicklung und Creator-Auszahlungen.
- **Verschlüsselung bei Übertragung:** Ja (HTTPS/TLS).
- **Konto-Löschung möglich:** Ja — direkt in der App (Profil → Konto löschen) sowie über Web-URL `https://ugc-vz.de/konto/loeschen`.
- **Werbung / Tracking-SDKs:** Nein (keine Ad-SDKs).

---

## 6. Store-Grafiken (noch manuell für Play Console bereitzustellen)
- **App-Icon (512 × 512 PNG):** bereits im Repo unter `public/web-app-manifest-512x512.png` (bzw. `public/brand/ugcvz-app-icon-1024.png`).
- **Funktionsgrafik (Feature Graphic):** `1024 × 500 px` PNG/JPEG.
- **Smartphone-Screenshots:** mindestens 2 (besser 4) Screenshots von `/konto/app` bei `1080 × 1920 px` (Kampagnen, Clip-Teilen, Auszahlung, Profil).
- **Hinweis Account-Typ:** Falls dein Play-Developer-Konto als **Organisationskonto** (z. B. `track by track GmbH`) verifiziert ist, kannst du direkt in Produktion einreichen; bei einem nach Nov 2023 erstellten Privatkonto verlangt Google vorher einen 14-tägigen geschlossenen Test mit mindestens 12 Testern.
