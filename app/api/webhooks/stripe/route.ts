import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import type Stripe from 'stripe';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import {
  finalizeCreatorPayoutPaid,
  getCreatorTaxProfile,
  recordWebhookEventOnce,
  revertCreatorPayoutFailed,
  settleTopupIdempotently,
  type PayInMethod,
} from '@/app/lib/payments-ledger';
import { issueCreditNoteForPayout } from '@/app/lib/credit-note-generator';
import { constructVerifiedStripeEvent } from '@/app/lib/stripe-connect';
import { sendPlausibleServerEvent } from '@/app/lib/plausible-server';
import { recordBrandPaymentFunnelStage } from '@/app/lib/funnel-tracking';
import {
  buildBrandWalletTopupCreditedNotification,
  sendCampaignNotificationEmail,
} from '@/app/lib/campaign-notification-email';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const METHOD_LABELS: Record<string, string> = {
  sepa_debit: 'SEPA-Lastschrift',
  bank_transfer: 'Banküberweisung',
  card: 'Kredit-/Debitkarte',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
  paypal: 'PayPal',
};

async function notifyBrandWalletCredited(
  sql: ReturnType<typeof getDatabase>,
  brandId: string,
  creditedCents: number,
  method: string,
): Promise<void> {
  try {
    const [brand] = (await sql.query(
      `SELECT email, contact_name, company_name FROM brand_accounts WHERE id = $1 LIMIT 1`,
      [brandId],
    )) as unknown as Array<{ email?: string; contact_name?: string; company_name?: string }>;
    if (!brand?.email) return;

    const draftRows = (await sql.query(
      `SELECT public_id, title
       FROM brand_campaigns
       WHERE brand_id = $1 AND status = 'draft'
       ORDER BY created_at DESC
       LIMIT 3`,
      [brandId],
    )) as unknown as Array<{ public_id: string; title: string }>;

    const mail = buildBrandWalletTopupCreditedNotification({
      brandContactName: String(brand.contact_name || brand.company_name || 'Team'),
      creditedCents,
      methodLabel: METHOD_LABELS[method] || method,
      draftCampaigns: draftRows.map((r) => ({
        publicId: String(r.public_id),
        title: String(r.title),
      })),
    });

    await sendCampaignNotificationEmail({
      to: String(brand.email),
      ...mail,
      category: 'brand_wallet_topup_credited',
      audience: 'brand',
    });
  } catch (err) {
    console.warn(
      'Brand wallet credited notification failed:',
      err instanceof Error ? err.message : 'unknown error',
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature');

  let event: Stripe.Event;
  try {
    event = constructVerifiedStripeEvent(rawBody, signature);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid Stripe signature' },
      { status: 400 },
    );
  }

  const sql = getDatabase();

  // 100 % Idempotenz: doppelte Stripe-Events sofort mit 200 bestaetigen ohne Doppelbuchung
  const isNewEvent = await recordWebhookEventOnce(sql, event.id, event.type);
  if (!isNewEvent) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        const brandId = session.metadata?.ugc_vz_brand_id;
        // Multi-Projekt-Schutz: dieses Stripe-Konto bedient auch andere track-by-track-Projekte.
        // Fremde Checkout-Sessions ohne ugc_vz_brand_id sauber mit 200 ignorieren statt 500!
        if (!brandId) {
          break;
        }
        if (event.type === 'checkout.session.async_payment_succeeded' || session.payment_status === 'paid') {
          const amountCents = Number(session.metadata?.topup_amount_cents || 0);
          const method = (session.metadata?.topup_method || 'sepa_debit') as PayInMethod;
          const settled = await settleTopupIdempotently(sql, {
            providerRef: session.id,
            brandId,
            amountCents: amountCents > 0 ? amountCents : undefined,
            method,
          });
          if (settled.settledNow && settled.creditedCents > 0) {
            await recordBrandPaymentFunnelStage(sql, {
              brandId,
              amountCents: settled.creditedCents,
              method,
              providerRef: session.id,
            });
            await sendPlausibleServerEvent({
              name: 'wallet_topup_paid',
              path: '/brand',
              props: { method },
              revenue: { currency: 'EUR', amount: settled.creditedCents / 100 },
            });
            await notifyBrandWalletCredited(sql, brandId, settled.creditedCents, method);
          }
        }
        break;
      }

      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (!session.metadata?.ugc_vz_brand_id) {
          break;
        }
        await sql.query(
          `UPDATE wallet_topups
           SET status = 'failed'
           WHERE provider_ref = $1 AND status = 'pending'`,
          [session.id],
        );
        break;
      }

      case 'payment_intent.succeeded': {
        const pi = event.data.object as Stripe.PaymentIntent;
        const brandId = pi.metadata?.ugc_vz_brand_id;
        const amountCents = Number(pi.metadata?.topup_amount_cents || pi.amount_received || 0);
        const method = (pi.metadata?.topup_method || 'sepa_debit') as PayInMethod;
        if (brandId && amountCents > 0) {
          const settled = await settleTopupIdempotently(sql, {
            providerRef: pi.id,
            brandId,
            amountCents,
            method,
          });
          if (settled.settledNow && settled.creditedCents > 0) {
            await recordBrandPaymentFunnelStage(sql, {
              brandId,
              amountCents: settled.creditedCents,
              method,
              providerRef: pi.id,
            });
            await sendPlausibleServerEvent({
              name: 'wallet_topup_paid',
              path: '/brand',
              props: { method },
              revenue: { currency: 'EUR', amount: settled.creditedCents / 100 },
            });
            await notifyBrandWalletCredited(sql, brandId, settled.creditedCents, method);
          }
        }
        break;
      }

      case 'customer_cash_balance_transaction.created': {
        const tx = event.data.object as Stripe.CustomerCashBalanceTransaction;
        if (tx.type === 'funding' && tx.net_amount > 0 && typeof tx.customer === 'string') {
          const [wallet] = await sql.query(
            `SELECT brand_id FROM brand_wallets WHERE stripe_customer_id = $1 LIMIT 1`,
            [tx.customer],
          );
          if (wallet?.brand_id) {
            const settled = await settleTopupIdempotently(sql, {
              providerRef: tx.id,
              brandId: String(wallet.brand_id),
              grossBankTransferCents: tx.net_amount,
              method: 'bank_transfer',
            });
            if (settled.settledNow && settled.creditedCents > 0) {
              await recordBrandPaymentFunnelStage(sql, {
                brandId: String(wallet.brand_id),
                amountCents: settled.creditedCents,
                method: 'bank_transfer',
                providerRef: tx.id,
              });
              await sendPlausibleServerEvent({
                name: 'wallet_topup_paid',
                path: '/brand',
                props: { method: 'bank_transfer' },
                revenue: { currency: 'EUR', amount: settled.creditedCents / 100 },
              });
              await notifyBrandWalletCredited(sql, String(wallet.brand_id), settled.creditedCents, 'bank_transfer');
            }
          }
        }
        break;
      }

      case 'account.updated': {
        const account = event.data.object as Stripe.Account;
        const connectedAccountId = event.account || account.id;
        if (!connectedAccountId) break;
        const verified = Boolean(account.payouts_enabled && account.details_submitted);
        const status = verified
          ? 'verified'
          : account.requirements?.disabled_reason
            ? 'restricted'
            : 'pending';
        await sql.query(
          `UPDATE creator_balances
           SET stripe_onboarding_status = $1, updated_at = now()
           WHERE stripe_connect_account_id = $2`,
          [status, connectedAccountId],
        );
        break;
      }

      case 'transfer.created':
      case 'transfer.reversed': {
        // Bewusst als 200 OK quittiert; Auszahlungs-Finalisierung & Gutschrift laufen ueber Connect payout.paid / payout.failed.
        break;
      }

      case 'payout.paid': {
        const payout = event.data.object as Stripe.Payout;
        const payoutId = payout.metadata?.ugc_vz_payout_id;
        if (payoutId) {
          const finalized = await finalizeCreatorPayoutPaid(sql, {
            payoutId,
            providerPayoutRef: payout.id,
          });
          if (finalized.transitionedNow && finalized.creatorId) {
            const taxProfile = await getCreatorTaxProfile(sql, finalized.creatorId);
            if (taxProfile) {
              const creditNote = await issueCreditNoteForPayout(sql, {
                payoutId,
                creatorId: finalized.creatorId,
                amountCents: finalized.amountCents,
                taxProfile,
              });

              // Best-Effort Versand der Gutschrift-PDF per E-Mail an den Creator
              if (process.env.RESEND_API_KEY) {
                const [contact] = await sql.query(
                  `SELECT email FROM creator_private_contacts WHERE creator_id = $1 LIMIT 1`,
                  [finalized.creatorId],
                );
                if (contact?.email) {
                  const resend = new Resend(process.env.RESEND_API_KEY);
                  const payoutGrossLabel = (creditNote.tax.grossCents / 100).toLocaleString('de-DE', {
                    minimumFractionDigits: 2,
                  });
                  const vatSuffix = creditNote.tax.vatCents > 0 ? ' (inkl. 19 % USt.)' : '';
                  await resend.emails
                    .send({
                      from: process.env.RESEND_FROM || 'UGC VZ <hi@ugc-vz.de>',
                      to: String(contact.email),
                      subject: `Deine UGC VZ Gutschrift ${creditNote.number}`,
                      text: `Hallo ${taxProfile.legalName},\n\ndeine Auszahlung über ${payoutGrossLabel} €${vatSuffix} wurde ausgeführt. Im Anhang findest du deine Gutschrift ${creditNote.number} (PDF inkl. ZUGFeRD-XML).\n\nViele Grüße\nUGC VZ`,
                      attachments: [
                        {
                          filename: `${creditNote.number}.pdf`,
                          content: Buffer.from(creditNote.pdfBytes).toString('base64'),
                        },
                      ],
                    })
                    .catch(() => {});
                }
              }
            }
          }
        }
        break;
      }

      case 'payout.failed': {
        const payout = event.data.object as Stripe.Payout;
        const payoutId = payout.metadata?.ugc_vz_payout_id;
        if (payoutId) {
          await revertCreatorPayoutFailed(sql, payoutId);
        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error('Stripe webhook handling failed', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 });
  }
}
