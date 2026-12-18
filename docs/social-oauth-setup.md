# YouTube, TikTok & Instagram API-Setup + App-Review-Vorlagen (UGC VZ)

Die kompletten OAuth-2.0-Endpunkte (`app/api/auth/tiktok/*`, `app/api/auth/instagram/*`) sowie der stündliche offizielle View-Sync-Worker (`/api/cron/sync-views` in `vercel.json`) sind in UGC VZ bereits live eingebaut. Bis zum Abschluss der App Reviews funktioniert für alle Creator weiterhin sofort die **Bio-Code-Verifizierung (`UGCVZ-XXXXXX`)**.

---

## Schnellübersicht: URLs, Scopes & Vercel Environment Variables

| Plattform | Zweck & Endpoints | OAuth Redirect URI (exakt so eintragen!) | Benötigte Vercel Env-Vars | Review-Dauer |
| --- | --- | --- | --- | --- |
| **YouTube Data API v3** | Offizielle Video-Views, Likes, Kommentare & **Channel-Ownership-Check** (`snippet.channelId` gegen verifizierten Kanal) | *kein OAuth nötig* | `YOUTUBE_API_KEY` | **Sofort (0 Tage, kein Review)** |
| **TikTok Login Kit + Display API v2** | Account-Verifizierung, Profil- & Video-Vorschau (`/v2/user/info/`, `/v2/video/list/`) + automatischer View-Sync (`/v2/video/query/`) | `https://ugc-vz.de/api/auth/tiktok/callback` | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_OAUTH_PUBLIC=false` *(erst nach Review auf `true`!)*, `TIKTOK_OAUTH_PREVIEW_EMAILS=<deine-creator-email>` | **Sandbox sofort (bis 10 Test-Creator)** · Live ca. **1–2 Wochen** |
| **Instagram / Meta Unified Login (v27.0)** | Account-Verifizierung (`/me/assigned_instagram_accounts`) + automatischer Reel/Post-View-Sync via `/{ig-user-id}/media` & `/{media-id}/insights` (`views,shares`) | `https://ugc-vz.de/api/auth/instagram/callback` | `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_LOGIN_CONFIG_ID` *(Pflicht)*, `INSTAGRAM_OAUTH_PUBLIC=false` *(erst nach Review auf `true`!)* | **App-Tester sofort** · Live nach Business Verification + Review ca. **1–3 Wochen** |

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

## Teil 3: Instagram / Meta Developer App (Meta Unified Login · Graph API v27.0)

### 3.1 Meta Unified Login (Facebook Login for Business mit `config_id`)
Meta hat den älteren „Instagram Login“ für neue Apps eingestellt und durch **Instagram API with Unified Login** ersetzt (auf Basis von *Facebook Login for Business* mit **System-User-Token** ohne Ablauf). Unser Backend in `app/lib/social-oauth.ts`, `app/api/auth/instagram/callback/route.ts` & `app/lib/social-view-sync.ts` nutzt ausschließlich **Unified Login** auf `graph.facebook.com/v27.0`:

| Kriterium | **Meta Unified Login (Standard)** |
| --- | --- |
| **Facebook-Seite für Creator nötig?** | **Nein!** Creator loggt sich direkt mit Instagram ein |
| **Login-URL** | `https://www.facebook.com/dialog/oauth` mit `client_id`, `config_id`, `response_type=code`, `override_default_response_type=true`, `state` (CSRF), `redirect_uri=https://ugc-vz.de/api/auth/instagram/callback` |
| **Vercel Env-Vars** | `INSTAGRAM_APP_ID` *(Meta App ID)*, `INSTAGRAM_APP_SECRET`, **`INSTAGRAM_LOGIN_CONFIG_ID`** *(Pflicht)*, `INSTAGRAM_OAUTH_PUBLIC=false`, `INSTAGRAM_OAUTH_PREVIEW_EMAILS=<email>` |
| **Benötigte Meta-Permissions** | Ausschließlich **`instagram_basic`** und **`instagram_manage_insights`** |
| **Account-Abruf (Graph API v27.0)** | `GET graph.facebook.com/v27.0/me/assigned_instagram_accounts`, danach `GET /{ig-user-id}` (`username`, `followers_count`, Profilfelder) |
| **Reels & View-Metriken (Graph API v27.0)** | `GET graph.facebook.com/v27.0/{ig-user-id}/media` und `GET graph.facebook.com/v27.0/{media-id}/insights?metric=views,shares` |

> **Sichtbarkeits-Schutz (`INSTAGRAM_OAUTH_PUBLIC`):** Solange das Meta App Review läuft, lasst `INSTAGRAM_OAUTH_PUBLIC=false` in Vercel. Normale Creator sehen den Instagram-Button nicht und werden auch serverseitig auf `/api/auth/instagram/start` abgewiesen. Für euch selbst und Reviewer ist der Button über `INSTAGRAM_OAUTH_PREVIEW_EMAILS` / `APP_REVIEW_TEST_EMAIL` oder über `https://ugc-vz.de/konto?oauth_preview=1#social-verify` sichtbar.
>
> **Reviewer-Login ohne Postfach-Zugriff:** Über die temporären Vercel-Variablen `APP_REVIEW_TEST_EMAIL` und `APP_REVIEW_TEST_OTP` (6 Ziffern) kann sich ausschließlich dieses eine Test-Creator-Konto unter `/konto` ohne E-Mail-Postfach-Zugriff anmelden (inkl. Brute-Force-Sperre nach 5 Fehlversuchen für 30 Minuten, persistent in PostgreSQL). **Beide Variablen nach Abschluss der Reviews direkt wieder aus Vercel löschen!**
>
> **Meta Domain Verification (`ugc-vz.de`):** Den Verification-Code aus dem Meta Business Manager einfach als `FACEBOOK_DOMAIN_VERIFICATION=<code-ohne-html>` in Vercel setzen und neu deployen (`app/layout.tsx` rendert `<meta name="facebook-domain-verification" ... />` automatisch).

### 3.2 App konfigurieren (Unified Login)
1. **Meta Business Verification** im [Meta Business Manager](https://business.facebook.com/settings/security) prüfen (track by track GmbH) und unter *Brand Safety → Domains* `ugc-vz.de` per `FACEBOOK_DOMAIN_VERIFICATION` verifizieren.
2. Auf [https://developers.facebook.com/apps/](https://developers.facebook.com/apps/) App `UGC VZ` öffnen → *Use cases → Manage messaging & content on Instagram → Customize → API setup with Unified login*.
3. Neue Konfiguration anlegen: **System user access token** (Ablauf: *Never* / 60 Tage), Asset: **nur Instagram-Konto**, Berechtigungen: **nur `instagram_basic` und `instagram_manage_insights`**, Redirect URI exakt:
   ```text
   https://ugc-vz.de/api/auth/instagram/callback
   ```
4. Unter **App Roles → Roles** euer Instagram-Creator-/Business-Konto als Tester hinzufügen und die Einladung unter *Instagram Web → Einstellungen → Website-Berechtigungen → Apps und Websites → Tester-Einladungen* annehmen.
5. Env-Vars in Vercel setzen (`INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_LOGIN_CONFIG_ID`, `INSTAGRAM_OAUTH_PUBLIC=false`, `INSTAGRAM_OAUTH_PREVIEW_EMAILS`), redeployen und testen.

### 3.3 Copy-Paste-Texte für das Meta App Review (Unified Login, Englisch)

**Permission `instagram_basic` – Use Case Explanation (Copy-Paste):**
```text
UGC VZ (https://ugc-vz.de) is a DACH creator directory and brand campaign platform. Creators with an Instagram Creator or Business account click "Mit Instagram verbinden" inside their private creator dashboard (/konto#social-verify) using Meta Unified Login.

We use `instagram_basic` exclusively to identify the creator's assigned Instagram account (GET /me/assigned_instagram_accounts and GET /{ig-user-id}?fields=id,username,name,followers_count,media_count,profile_picture_url,biography), display a verified Instagram profile card and their latest 5 posts/Reels (GET /{ig-user-id}/media) inside /konto#social-verify, and verify ownership of Reels submitted to brand campaigns. UGC VZ never publishes content, sends messages, or accesses personal accounts.
```

**Permission `instagram_manage_insights` – Use Case Explanation (Copy-Paste):**
```text
We use `instagram_manage_insights` solely to read official post-level performance metrics (views and shares via GET /{media-id}/insights?metric=views,shares, alongside public like_count and comments_count) for the creator's latest posts/Reels shown in /konto#social-verify and for Reels explicitly submitted to active Pay-per-View (CPM/TKP) brand campaigns on UGC VZ. This replaces manipulable screenshots with official Meta metrics for transparent reporting and capped payouts.
```

**Reviewer Step-by-Step Instructions (Copy-Paste):**
```text
1. Open https://ugc-vz.de/konto?oauth_preview=1#social-verify and sign in with the test creator email and 6-digit login code provided in the review credentials.
2. Scroll to "Kanäle verbinden & verifizieren" (#social-verify) and click "Mit Instagram verbinden →".
3. Authorize `instagram_basic` and `instagram_manage_insights` via Meta Unified Login with the provided Instagram Creator/Business test account.
4. Observe the redirect back to https://ugc-vz.de/konto?oauth=instagram_ok#social-verify, showing the verified Instagram profile card (avatar, username, bio, followers, media count) and "Deine letzten Instagram-Beiträge & Reels" with live views from /{media-id}/insights.
5. Open https://ugc-vz.de/konto/kampagnen, select the internal test campaign, and submit a public Reel URL from the connected Instagram account to see official Reel views synced automatically via the Meta Graph API.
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
