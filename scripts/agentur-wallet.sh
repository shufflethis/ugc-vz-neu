#!/usr/bin/env bash
set -euo pipefail

# Interaktives Agenturkunden-Wallet-Skript fuer UGC VZ (famefact / track by track GmbH)
# Aufruf auf dem Server:
#   cd ~/ugc-vz-neu && ./scripts/agentur-wallet.sh
# oder:
#   npm run wallet:agentur

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_DIR}"

ENV_FLAG=()
if [[ -f "${REPO_DIR}/.env.local" ]]; then
  ENV_FLAG=(--env-file=.env.local)
elif [[ -f "${REPO_DIR}/.env" ]]; then
  ENV_FLAG=(--env-file=.env)
elif [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Fehler: Weder .env.local noch .env noch DATABASE_URL gefunden." >&2
  exit 1
fi

run_cli() {
  node "${ENV_FLAG[@]}" --import tsx scripts/credit-brand-wallet.ts "$@"
}

echo ""
echo "=============================================="
echo "  UGC VZ · Agenturkunden-Wallet (Operator)"
echo "=============================================="
echo "  1) Guthaben nach Rechnung einbuchen (Agenturkunde)"
echo "  2) Alle Brand-Konten & offene Zahlungen anzeigen"
echo "  3) Offene Zahlung (RE-...) abbrechen / stornieren"
echo "  4) Rechnungsadresse einer Rechnung korrigieren"
echo "  5) Firmennamen eines Brand-Kontos aendern"
echo "=============================================="
read -r -p "Aktion waehlen [1-5]: " ACTION

case "${ACTION}" in
  1)
    echo ""
    echo "--- Vorhandene Brand-Konten ---"
    run_cli --list-brands
    echo ""
    read -r -p "Brand-Login-E-Mail (z. B. florian.runge@famefact.com): " BRAND_EMAIL
    echo ""
    echo "Budget-Eingabe:"
    echo "  a) Gewuenschter Creator-Pool in EUR (z. B. 1500 -> rechnet automatisch 1.765 EUR netto inkl. 15 % Fee)"
    echo "  b) Direktes Netto-Budget in EUR (z. B. 1765)"
    read -r -p "Modus [a/b] (Standard: a): " BUDGET_MODE
    BUDGET_MODE="${BUDGET_MODE:-a}"

    AMOUNT_ARGS=()
    if [[ "${BUDGET_MODE}" == "b" || "${BUDGET_MODE}" == "B" ]]; then
      read -r -p "Netto-Guthaben in EUR (z. B. 1765): " NET_EUR
      AMOUNT_ARGS=("--net-eur=${NET_EUR}")
    else
      read -r -p "Gewuenschter Creator-Pool in EUR (z. B. 1500): " POOL_EUR
      AMOUNT_ARGS=("--creator-pool-eur=${POOL_EUR}")
    fi

    DEFAULT_REF="invoice_$(date +%Y%m%d_%H%M)"
    read -r -p "Eindeutige Rechnungs-Referenz [${DEFAULT_REF}]: " REF
    REF="${REF:-${DEFAULT_REF}}"
    read -r -p "Rechnungs-Firma (z. B. Nebelkind GmbH): " COMPANY
    read -r -p "Strasse & Hausnummer: " STREET
    read -r -p "PLZ: " ZIP
    read -r -p "Ort: " CITY
    read -r -p "Land [DE]: " COUNTRY
    COUNTRY="${COUNTRY:-DE}"
    read -r -p "USt-IdNr. (optional, Enter fuer leer): " VAT_ID

    ARGS=(
      "--brand-email=${BRAND_EMAIL}"
      "${AMOUNT_ARGS[@]}"
      "--ref=${REF}"
      "--company=${COMPANY}"
      "--street=${STREET}"
      "--zip=${ZIP}"
      "--city=${CITY}"
      "--country=${COUNTRY}"
    )
    if [[ -n "${VAT_ID}" ]]; then
      ARGS+=("--vat-id=${VAT_ID}")
    fi

    echo ""
    echo "--- VORSCHAU (DRY-RUN, noch nichts gebucht) ---"
    run_cli "${ARGS[@]}"
    echo ""
    read -r -p "Jetzt verbindlich ins Wallet buchen? (ja/nein): " CONFIRM
    if [[ "${CONFIRM}" == "ja" ]]; then
      run_cli "${ARGS[@]}" --apply
      echo "Fertig: Guthaben wurde gebucht."
    else
      echo "Abgebrochen — es wurde nichts geaendert."
    fi
    ;;

  2)
    run_cli --list-brands
    ;;

  3)
    read -r -p "Offene Rechnungsnummer (z. B. RE-2026-274656): " INV
    echo ""
    echo "--- VORSCHAU (DRY-RUN) ---"
    run_cli "--cancel-invoice=${INV}"
    echo ""
    read -r -p "Diese offene Zahlung wirklich abbrechen? (ja/nein): " CONFIRM
    if [[ "${CONFIRM}" == "ja" ]]; then
      run_cli "--cancel-invoice=${INV}" --apply
    else
      echo "Abgebrochen."
    fi
    ;;

  4)
    read -r -p "Rechnungsnummer (z. B. RE-2026-274656): " INV
    read -r -p "Korrekte Firma: " COMPANY
    read -r -p "Strasse & Hausnummer: " STREET
    read -r -p "PLZ: " ZIP
    read -r -p "Ort: " CITY
    read -r -p "Land [DE]: " COUNTRY
    COUNTRY="${COUNTRY:-DE}"
    read -r -p "USt-IdNr. (optional): " VAT_ID

    ARGS=(
      "--fix-invoice=${INV}"
      "--company=${COMPANY}"
      "--street=${STREET}"
      "--zip=${ZIP}"
      "--city=${CITY}"
      "--country=${COUNTRY}"
    )
    if [[ -n "${VAT_ID}" ]]; then
      ARGS+=("--vat-id=${VAT_ID}")
    fi

    echo ""
    echo "--- VORSCHAU (DRY-RUN) ---"
    run_cli "${ARGS[@]}"
    echo ""
    read -r -p "Rechnungsadresse jetzt speichern? (ja/nein): " CONFIRM
    if [[ "${CONFIRM}" == "ja" ]]; then
      run_cli "${ARGS[@]}" --apply
    else
      echo "Abgebrochen."
    fi
    ;;

  5)
    read -r -p "Brand-Login-E-Mail (z. B. gw@famefact.com): " EMAIL
    read -r -p "Neuer Firmenname (z. B. famefact / track by track GmbH): " COMPANY
    echo ""
    echo "--- VORSCHAU (DRY-RUN) ---"
    run_cli "--rename-brand-email=${EMAIL}" "--company=${COMPANY}"
    echo ""
    read -r -p "Firmennamen jetzt aendern? (ja/nein): " CONFIRM
    if [[ "${CONFIRM}" == "ja" ]]; then
      run_cli "--rename-brand-email=${EMAIL}" "--company=${COMPANY}" --apply
    else
      echo "Abgebrochen."
    fi
    ;;

  *)
    echo "Ungueltige Auswahl."
    exit 1
    ;;
esac
