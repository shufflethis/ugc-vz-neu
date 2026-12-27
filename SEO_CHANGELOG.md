# SEO Changelog ugc-vz.de (2026-12-24)

Modus: `pr-only`. Datenbasis: GSC 2026-11-24 bis 2026-12-21 (`opportunities.json`).
Kein `traffic_drop_alert`, keine URLs im Cooldown gemeldet.

## Geänderte Dateien
1. `app/brands/ugc-agentur-berlin/page.tsx`
   - Anlass: "ugc agentur" 229 Impressionen, Pos. 59,2; "user generated content agentur" 23, Pos. 34,6; "ugc agentur deutschland" 14; "ugc agenturen" 14. Seite war sehr dünn.
   - Title um "Deutschland" erweitert, Description neu, H1 unverändert.
   - Antwort im ersten Absatz, Vergleichstabelle Self-Service und betreute Produktion, Auswahlfragen, 4 FAQ mit `FAQPage`, `BreadcrumbList`, interne Links.
   - Preise, Gebühr und Profilzahl kommen aus den bestehenden Konstanten.
2. `app/creator/ugc-creator-jobs/page.tsx`
   - Anlass: "ugc creator" auf dieser URL Pos. 11,6 (37 Impressionen); "ugc aufträge finden" 23 Impressionen, Pos. 35,1.
   - Neue H2 "UGC Aufträge finden" mit direkter Antwort und drei Wegen, 2 zusätzliche FAQ (auch im Schema), Link zu "UGC Creator werden".
   - Title, Description und H1 unverändert.

## Bewusst ausgelassen
- `/brands/ugc-creator-preise`, `/ugc-creator-finden`, `/ugc-kosten-rechner`, `/creator/ugc-creator-werden`: am 18.12.2026 überarbeitet, Wirkung noch nicht messbar.
- Startseite zu "ugc vz": Pos. 1; Impressionen verteilen sich auf mehrere eigene URLs.
- WebMCP `form-quality` (Score 97, Grade A): in diesem Lauf nicht bearbeitet, beide Aktionen gingen an die Suchlücken.

## Prüfung
- `tsc --noEmit`: ok. `next build`: ok.
- Tests `etappe5-subpages`, `i18n-darkmode`, `platform-pricing`: ok.
- Beide Seiten lokal gerendert: HTTP 200, JSON-LD parsebar, interne Hauptlinks 200.
