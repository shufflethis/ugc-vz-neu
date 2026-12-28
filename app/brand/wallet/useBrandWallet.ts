'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  BrandBillingTier,
  BrandComplianceStatus,
  IndustryCategory,
} from '@/app/lib/high-risk-compliance';

export interface WalletResponse {
  success: boolean;
  stripeConfigured: boolean;
  virtualIbanEnabled?: boolean;
  migrationPending?: boolean;
  billingProfile?: {
    industryCategory: IndustryCategory;
    billingTier: BrandBillingTier;
    complianceStatus: BrandComplianceStatus;
    highRiskFeeBps: number;
    website?: string;
    latestComplianceRequest?: {
      id: string;
      industryCategory: string;
      preferredContact: string;
      preferredPsp: string;
      status: string;
      createdAt: string;
    } | null;
  };
  wallet: {
    availableCents: number;
    reservedCents: number;
    virtualIban: string | null;
    virtualBic: string | null;
    virtualBankName: string | null;
    virtualAccountHolder: string | null;
    billingCompany?: string;
    billingCountry?: string;
    billingVatId?: string;
    billingStreet?: string;
    billingPostalCode?: string;
    billingCity?: string;
  };
  topups: Array<{
    id: string;
    amountCents: number;
    surchargeCents: number;
    surchargeLabel: string;
    vatRateType?: string;
    vatCents?: number;
    totalChargedCents: number;
    method: string;
    status: string;
    invoiceNumber: string | null;
    createdAt: string;
  }>;
  reservations: Array<{
    campaignId: string;
    campaignPublicId: string;
    title: string;
    budgetCapCents: number;
    platformFeeBps: number;
    creatorPoolCapCents: number;
    reservedCents: number;
    releasedCreatorCents: number;
    releasedFeeCents: number;
    status: string;
  }>;
  refundRequests?: Array<{
    id: string;
    amountCents: number;
    vatRateType: string;
    vatCents: number;
    grossRefundCents: number;
    refundMethod: string;
    iban: string;
    accountHolder: string;
    reason: string;
    status: 'requested' | 'refunded' | 'rejected';
    stornoInvoiceNumber: string;
    sourceInvoiceNumber?: string;
    adminNote: string;
    createdAt: string;
    processedAt: string | null;
  }>;
}

export function fmtEur(cents: number): string {
  return `${(cents / 100).toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}\u00a0€`;
}

/** Freigegebene Creator-Auszahlungen plus Servicegebuehr ueber alle Reservierungen. */
export function sumSpentCents(data: WalletResponse | null): number {
  return (data?.reservations || []).reduce((sum, r) => sum + r.releasedCreatorCents + r.releasedFeeCents, 0);
}

/**
 * Ein Wallet-Stand fuer Uebersicht und Guthaben-Bereich.
 * Ein Ladefehler bleibt als Fehler sichtbar und wird nie als 0,00 € dargestellt.
 */
export function useBrandWallet() {
  const [data, setData] = useState<WalletResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  const reload = useCallback(async () => {
    try {
      const res = await fetch('/api/brand/wallet', { cache: 'no-store' });
      const json = (await res.json()) as WalletResponse;
      if (!res.ok || !json.success) throw new Error('wallet_unavailable');
      setData(json);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, status, reload };
}

export type BrandWallet = ReturnType<typeof useBrandWallet>;
