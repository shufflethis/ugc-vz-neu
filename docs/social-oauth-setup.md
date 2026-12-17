# YouTube, TikTok & Instagram API-Setup + App-Review-Vorlagen (UGC VZ)

Die kompletten OAuth-2.0-Endpunkte (`app/api/auth/tiktok/*`, `app/api/auth/instagram/*`) sowie der stündliche offizielle View-Sync-Worker (`/api/cron/sync-views` in `vercel.json`) sind in UGC VZ bereits live eingebaut. Bis zum Abschluss der App Reviews funktioniert für alle Creator weiterhin sofort die **Bio-Code-Verifizierung (`UGCVZ-XXXXXX`)**.

---

## Schnellübersicht: URLs, Scopes & Vercel Environment Variables

| Plattform | Zweck & Endpoints | OAuth Redirect URI (exakt so eintragen!) | Benötigte Vercel Env-Vars | Review-Dauer |
| --- | --- | --- | --- | --- |
| **YouTube Data API v3** | Offizielle Video-Views, Likes, Kommentare & **Channel-Ownership-Check** (`snippet.channelId` gegen verifizierten Kanal) | *kein OAuth nötig* | `YOUTUBE_API_KEY` | **Sofort (0 Tage, kein Review)** |
| **TikTok Login Kit + Display API v2** | Account-Verifizierung, Profil- & Video-Vorschau (`/v2/user/info/`, `/v2/video/list/`) + automatischer View-Sync (`/v2/video/query/`) | `https://ugc-vz.de/api/auth/tiktok/callback` | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_OAUTH_PUBLIC=false` *(erst nach Review auf `true`!)*, `TIKTOK_OAUTH_PREVIEW_EMAILS=<deine-creator-email>` | **Sandbox sofort (bis 10 Test-Creator)** · Live ca. **1–2 Wochen** |
| **Instagram / Meta Graph API (v22+)** | Account-Verifizierung + automatischer Reel/Post-View-Sync via `/{media-id}/insights` (`views,shares`) | `https://ugc-vz.de/api/auth/instagram/callback` | `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_OAUTH_PUBLIC=true` *(erst nach Review!)*, optional `INSTAGRAM_LOGIN_CONFIG_ID` | **App-Tester sofort** · Live nach Business Verification + Review ca. **1–3 Wochen** |

### Pflicht-Basis-Variablen in Vercel (Production)
Ohne diese Variablen läuft der automatische stündliche Sync (`/api/cron/sync-views`) nicht produktiv:
- `NEXT_PUBLIC_BASE_URL=https://ugc-vz.de` *(exakt ohne `www.` und ohne Slash am Ende — muss 1:1 zur Redirect URI passen!)*
- `CRON_SECRET=<langer-zufaelliger-string>` *(Pflicht für Vercel Cron Authentication auf `/api/cron/sync-views`)*
- `SOCIAL_TOKEN_ENCRYPTION_KEY=<64-hex-zeichen>` *(AES-256-GCM Verschlüsselung der OAuth-Tokens in Neon; fällt sonst auf `CREATOR_SESSION_SECRET` zurück)*
- **Datenbank-Migrationen in Neon Production:** `025_social_view_sync.sql`, `031_campaign_payout_caps_and_cutoff.sql` und `032_tiktok_profile_metadata.sql` ausführen (`npm run db:migrate`).

### Pflicht-URLs für alle Developer-Portale
- **Website URL:** `https://ugc-vz.de`
- **Privacy Policy URL:** `https://ugc-vz.de/datenschutz`
- **Terms of Service URL:** `https://ugc-vz.de/agb`
- **Data Deletion Instructions URL (Meta):** `https://ugc-vz.de/datenschutz`
- **Contact / Support E-Mail:** `hi@ugc-vz.de`

---

## Teil 1: YouTube Data API v3 (5 Minuten · sofort produktiv!)

Für YouTube braucht ihr **kein App Review** und **kein OAuth-Login**. Ein kostenloser Google-API-Key reicht für öffentliche Videos, Shorts und den automatischen Channel-Eigentumsabgleich (`snippet.channelId` gegen den per Bio-Code verifizierten Creator-Kanal).

### 1.1 Schritt-für-Schritt-Anleitung
1. Öffne [https://console.cloud.google.com/](https://console.cloud.google.com/) und melde dich mit eurem Google-Workspace-/Business-Account an.
2. Oben links ein Projekt auswählen oder **Neues Projekt** anlegen (Name z. B. `ugc-vz-prod`).
3. Im Menü links **APIs & Dienste → Bibliothek** öffnen → nach **`YouTube Data API v3`** suchen → anklicken → **Aktivieren**.
4. Links auf **APIs & Dienste → Anmeldedaten** klicken → oben **+ Anmeldedaten erstellen → API-Schlüssel**.
5. Direkt auf **API-Schlüssel einschränken** (oder das Stift-Symbol beim neuen Key) klicken:
   - **Name:** `ugc-vz-youtube-view-sync`
   - **API-Einschränkungen → Schlüssel einschränken** → ausschließlich **`YouTube Data API v3`** anhaken → **Speichern**.
   - *(Keine HTTP-Referrer-Einschränkung setzen, da der Key serverseitig aus Vercel aufgerufen wird!)*
6. Den generierten Key (`AIza...`) in **Vercel → Project Settings → Environment Variables** eintragen:
   - Key: `YOUTUBE_API_KEY`
   - Environments: `Production` + `Preview`
7. Einmal neu deployen (oder bei Vercel auf *Redeploy*).

### 1.2 Was UGC VZ damit automatisch prüft
- Ruft `videos?part=snippet,statistics,status` (1 Quota-Unit pro Clip; kostenloses Tageslimit: 10.000 Units/Tag) ab.
- Erkennt gelöschte oder auf privat gestellte Videos automatisch (`status = 'rejected'`, `spend_eur_cents = 0`).
- Prüft gegen den verifizierten YouTube-Kanal des Creators in `creator_social_accounts` (`channels?part=id&forHandle=...` wird einmalig aufgelöst und in `provider_account_id` gecacht). Fremde Videos werden automatisch mit `youtube_channel_mismatch` geblockt.

---

## Teil 2: TikTok Developer App (Login Kit + Display API v2)

> **Wichtig:** Euer aktueller Code (`app/lib/social-oauth.ts`) fordert standardmäßig **`user.info.basic,user.info.profile,user.info.stats,video.list`** an. Aktiviert im TikTok Portal deshalb **beide Produkte**: **Login Kit** UND **Display API**! Ohne `video.list` funktioniert `/v2/video/query/` (automatisches View-Tracking) nicht.

### 2.1 App anlegen & Sandbox sofort testen
1. Öffne [https://developers.tiktok.com/](https://developers.tiktok.com/) und melde dich mit eurem Business-/Team-Account an.
2. Klicke auf **Manage Apps → Connect an app** (oder **Create an app**).
3. Basisdaten eintragen:
   - **App Name:** `UGC VZ`
   - **Category:** `Business / Marketing` (oder `Social Networking`)
   - **Web / Desktop URL:** `https://ugc-vz.de`
   - **Terms of Service URL:** `https://ugc-vz.de/agb`
   - **Privacy Policy URL:** `https://ugc-vz.de/datenschutz`
4. **Domain-Verifizierung** für `ugc-vz.de` abschließen (DNS-TXT-Record oder URL-Prefix-Verification im Portal).
5. Unter **Add Products** beide Produkte hinzufügen:
   - **Login Kit**
   - **Display API**
6. Bei **Login Kit → Web → Redirect URI** exakt eintragen:
   ```text
   https://ugc-vz.de/api/auth/tiktok/callback
   ```
7. **Scopes** aktivieren (alle 4):
   - `user.info.basic` *(Pflicht)*
   - `user.info.profile` *(für `@username`)*
   - `user.info.stats` *(für Follower-Zahl)*
   - **`video.list`** *(Pflicht für `/v2/video/query/` → offizielle View-, Like-, Kommentar- & Share-Zahlen!)*
8. **Sandbox anlegen** (links im Portal unter *Sandbox*):
   - Bis zu **10 TikTok-Accounts als Target Users** hinzufügen (z. B. euren Test-Account + Pilot-Creator wie Nebelkind).
   - **Sandbox Client Key** & **Sandbox Client Secret** zunächst zum Testen in Vercel als `TIKTOK_CLIENT_KEY` und `TIKTOK_CLIENT_SECRET` hinterlegen, redeployen und unter `https://ugc-vz.de/konto#social-verify` testen.
   - *(Nach bestandenem App Review durch die **Production** Keys ersetzen!)*

### 2.2 Copy-Paste-Texte für das TikTok App Review (Englisch)

**App Description / Summary (Copy-Paste):**
```text
UGC VZ (https://ugc-vz.de) is a creator directory and brand campaign workspace connecting User-Generated Content (UGC) creators in Germany, Austria, and Switzerland (DACH) with brands. Creators connect their TikTok account inside their private creator dashboard (/konto#social-verify) to verify channel ownership, display verified reach when applying to campaigns, and allow UGC VZ to automatically sync official video view and engagement counts for campaign clips they explicitly submit.
```

**Scope Justification – `user.info.basic` & `user.info.profile` (Copy-Paste):**
```text
We request user.info.basic and user.info.profile solely to confirm that the logged-in UGC VZ creator owns the TikTok account they link to their creator profile. We store their open_id, public username/handle, and profile URL to display a "Verified TikTok" badge in brand campaign applications and prevent channel spoofing. We never post content or perform actions on behalf of the user.
```

**Scope Justification – `user.info.stats` (Copy-Paste):**
```text
We request user.info.stats to read the creator's current public follower_count during account verification so brands reviewing campaign applications see accurate, verified channel reach instead of manually typed estimates.
```

**Scope Justification – `video.list` (Copy-Paste):**
```text
We request video.list exclusively to call POST /v2/video/query/ for specific TikTok video URLs that the creator manually submits to an active performance (CPM/TKP) brand campaign on UGC VZ. We read only id, view_count, like_count, comment_count, and share_count on an hourly schedule during the campaign window so brand campaign budgets and creator payouts are calculated transparently from official TikTok metrics instead of manipulable screenshots. We also detect if a submitted clip is deleted or set to private. We never modify or publish videos.
```

**Reviewer Test Steps (Copy-Paste):**
```text
1. Log in as a creator at https://ugc-vz.de/konto using the demo/reviewer email provided.
2. Scroll to "Kanäle verbinden & verifizieren" (#social-verify).
3. Click "Mit TikTok verbinden →".
4. Complete the TikTok OAuth consent screen granting user.info.basic, user.info.profile, user.info.stats, and video.list.
5. You are redirected back to https://ugc-vz.de/konto?oauth=tiktok_ok#social-verify where your connected TikTok @handle now appears with the green badge "Verifiziert · Auto-View-Sync aktiv".
6. Once the creator submits a public TikTok video URL to an active campaign in /konto, UGC VZ queries POST /v2/video/query/ with the creator's encrypted OAuth token (refreshed automatically via refresh_token) to display official view and engagement metrics in the campaign report.
```

---

## Teil 3: Instagram / Meta Developer App (Graph API v22+)

### 3.1 Zwei unterstützte Login-Wege — vor dem Review klar festlegen!
Euer Code in `app/lib/social-oauth.ts` unterstützt **beide** aktuellen Meta-Wege (die alte Basic Display API wurde Ende 2024 abgeschaltet, und Meta verlangt für beide Wege ein kostenloses Instagram **Creator- oder Business-Konto**):

| Kriterium | **Weg A (Empfohlen für Creator): Instagram API with Instagram Login** | **Weg B: Facebook Login for Business (Meta Unified Login)** |
| --- | --- | --- |
| **Facebook-Seite für Creator nötig?** | **Nein!** Creator loggt sich direkt mit Instagram ein | **Ja**, jeder Creator muss sein IG-Konto mit einer Facebook-Seite verknüpft haben |
| **Vercel Env-Vars** | `INSTAGRAM_APP_ID` *(Instagram App ID aus dem Instagram-Tab!)*, `INSTAGRAM_APP_SECRET`, **`INSTAGRAM_LOGIN_CONFIG_ID` leer lassen** | `INSTAGRAM_APP_ID` *(Meta App ID)*, `INSTAGRAM_APP_SECRET`, **`INSTAGRAM_LOGIN_CONFIG_ID=<config-id>`** |
| **Benötigte Meta-Permissions** | `instagram_business_basic`, `instagram_business_manage_insights` | `instagram_basic`, `instagram_manage_insights`, `pages_show_list` |
| **View-Metrik (Graph API v22+)** | `GET graph.instagram.com/{media-id}/insights?metric=views,shares` | `GET graph.facebook.com/v22.0/{media-id}/insights?metric=views,shares` |

> **Sichtbarkeits-Schutz (`INSTAGRAM_OAUTH_PUBLIC`):** Solange das Meta App Review noch läuft, lasst `INSTAGRAM_OAUTH_PUBLIC` in Vercel **unset** (oder `false`). Normale Creator sehen dann keinen fehlerhaften Instagram-Button. Für euch selbst, für Pilot-Tester und für den Meta-Reviewer-Screencast öffnet einfach:
> **`https://ugc-vz.de/konto?oauth_preview=1#social-verify`**
> Erst nachdem Meta **Advanced Access** freigegeben hat und die App auf **Live** steht, setzt `INSTAGRAM_OAUTH_PUBLIC=true` in Vercel!

### 3.2 App konfigurieren & Business Verification starten
1. **Meta Business Verification** im [Meta Business Manager](https://business.facebook.com/settings/security) starten (Handelsregisterauszug / Gewerbeanmeldung + Domain-Verifizierung für `ugc-vz.de`). Ohne abgeschlossene Business Verification schaltet Meta keinen *Advanced Access* frei!
2. Auf [https://developers.facebook.com/apps/](https://developers.facebook.com/apps/) eure App `UGC VZ` öffnen (oder neu anlegen: *Other → Business*).
3. Unter **App Settings → Basic**:
   - **App Domains:** `ugc-vz.de`
   - **Privacy Policy URL:** `https://ugc-vz.de/datenschutz`
   - **Terms of Service URL:** `https://ugc-vz.de/agb`
   - **User Data Deletion URL:** `https://ugc-vz.de/datenschutz`
4. **Redirect URI** exakt eintragen (je nach Weg unter *Instagram → Business Login* oder *Facebook Login for Business → Settings*):
   ```text
   https://ugc-vz.de/api/auth/instagram/callback
   ```
5. Unter **App Roles → Roles** (bzw. *Instagram Testers*) euer eigenes Instagram Creator-/Business-Konto (und ggf. Pilot-Creator) als Tester hinzufügen. Einladung in der Instagram-App unter *Einstellungen → Website-Berechtigungen → Apps und Websites → Tester-Einladungen* annehmen.
6. Env-Vars in Vercel setzen (`INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, ggf. `INSTAGRAM_LOGIN_CONFIG_ID`), redeployen und über `https://ugc-vz.de/konto?oauth_preview=1#social-verify` testen!

### 3.3 Copy-Paste-Texte für das Meta App Review (Englisch)

**Permission `instagram_business_basic` / `instagram_basic` – Use Case Explanation (Copy-Paste):**
```text
UGC VZ (https://ugc-vz.de) is a DACH creator directory and brand campaign platform. Creators who hold an Instagram Creator or Business account click "Mit Instagram verbinden" inside their private UGC VZ dashboard (/konto#social-verify).

We use this permission exclusively to verify account ownership (reading user_id, public username, and followers_count), display a "Verified Instagram" badge to brands reviewing campaign applications, and match submitted campaign Reel/post URLs against the creator's own media list (/{ig-user-id}/media or /me/media) so creators can only submit their own content. UGC VZ does not publish posts, read direct messages, or access private personal accounts.
```

**Permission `instagram_business_manage_insights` / `instagram_manage_insights` – Use Case Explanation (Copy-Paste):**
```text
We use this permission solely to read official post-level performance metrics (views and shares via /{media-id}/insights, alongside public like_count and comments_count) for Instagram Reels and posts that a connected creator has explicitly submitted to an active brand performance (CPM/TKP) campaign on UGC VZ. This replaces error-prone manual screenshots with verifiable official Meta metrics for transparent brand reporting and capped creator payouts. Data is polled hourly only while the campaign is active and before the campaign's counting cutoff date.
```

*(Nur falls Weg B / Facebook Login for Business genutzt wird)* **Permission `pages_show_list` – Use Case Explanation (Copy-Paste):**
```text
We use pages_show_list during the Facebook Login for Business OAuth callback (GET /me/accounts?fields=id,name,instagram_business_account{id,username,name,followers_count}) solely to identify which Instagram Business or Creator account is linked to the creator's Facebook Page so we can connect that Instagram account to their UGC VZ profile.
```

**Reviewer Step-by-Step Instructions (Copy-Paste):**
```text
1. Open https://ugc-vz.de/konto?oauth_preview=1#social-verify and sign in via 6-digit email login code (test creator email provided in the review credentials section).
2. In the section "Kanäle verbinden & verifizieren" (#social-verify), click "Mit Instagram verbinden →".
3. Authorize the requested read-only permissions with the provided Instagram Creator/Business test account.
4. Observe the redirect back to https://ugc-vz.de/konto?oauth=instagram_ok#social-verify where the connected @username is displayed with the green badge "Verifiziert · Auto-View-Sync aktiv".
5. When the creator submits one of their Instagram Reel URLs to a campaign in /konto, UGC VZ reads the Reel's official views and shares via /{media-id}/insights to update the campaign performance report.
```

---

## Teil 4: 60–90-Sekunden-Screencast-Drehbuch (für TikTok & Meta Pflicht!)

Beide Plattformen lehnen Anträge ohne Screencast ab — und der Screencast muss **jeden beantragten Scope sichtbar im Einsatz** zeigen (1080p, Loom / QuickTime / OBS, Adresszeile im Browser muss sichtbar sein!):

1. **0:00–0:10:** Browser zeigt `https://ugc-vz.de/konto` (für Meta: `https://ugc-vz.de/konto?oauth_preview=1#social-verify`), eingeloggt als Test-Creator.
2. **0:10–0:20:** Zur Karte **„Kanäle verbinden & verifizieren“** scrollen und Klick auf **„Mit TikTok verbinden →“** bzw. **„Mit Instagram verbinden →“** zeigen.
3. **0:20–0:40:** Offiziellen OAuth-Consent-Screen im Bild bestätigen — alle beantragten Scopes (inkl. `video.list` bzw. Insights) kurz sichtbar lassen!
4. **0:40–0:55:** Automatischer Redirect zurück auf `https://ugc-vz.de/konto?oauth=..._ok#social-verify` → grüner Banner + **„Verifiziert · Auto-View-Sync aktiv“** zeigen.
5. **0:55–1:20:** Kurz den eingereichten Test-Clip bzw. den Kampagnen-Report (`/brand/kampagnen/[id]`) zeigen, wo die automatisch per API synchronisierten Views & Interaktionen erscheinen (beweist den Verwendungszweck von `video.list` bzw. `instagram_manage_insights`).

---

## Teil 5: End-to-End-Verifikation nach dem Setzen der Vercel Keys

Sobald ein Key in Vercel hinterlegt und neu deployed ist:

1. **YouTube testen (sofort möglich):**
   - Im Creator-Konto unter `/konto#social-verify` einen eigenen YouTube-Kanal per Bio-Code verifizieren.
   - Ein öffentliches YouTube-Video/Short dieses Kanals in einer Testkampagne einreichen.
   - Cronjob manuell anstoßen:
     ```bash
     curl -H "Authorization: Bearer $CRON_SECRET" \
       "https://ugc-vz.de/api/cron/sync-views?limit=10"
     ```
   - Erwartete Antwort: `{"success":true,"checked":1,"updated":1,"deletedMarked":0,"skippedUnconfigured":0,"skippedCutoff":0,"errors":[]}`.
2. **TikTok / Instagram testen:**
   - Über `/konto#social-verify` (bzw. `/konto?oauth_preview=1#social-verify` für Meta) verbinden.
   - Prüfen, dass in `creator_social_accounts` nun `verification_method = 'oauth'`, `oauth_access_token_enc LIKE 'v1.%'`, `verified_at` und `provider_account_id` gespeichert sind.
   - Ein Video/Reel einreichen und `/api/cron/sync-views` wie oben aufrufen.
