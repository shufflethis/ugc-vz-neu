import { NextRequest, NextResponse } from 'next/server';
import { getDatabase, isDatabaseConfigured } from '@/app/lib/database';
import { BRAND_SESSION_COOKIE, isTrustedSameOrigin, verifyBrandSession } from '@/app/lib/brand-session';
import { cleanText, inviteCreatorsToCampaign } from '@/app/lib/brand-workspace';
import {
  buildCreatorInvitedNotification,
  sendCampaignNotificationEmail,
} from '@/app/lib/campaign-notification-email';
import { resolveCampaignOwnerBrandId } from '@/app/lib/brand-superadmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isTrustedSameOrigin(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const sessionBrandId = verifyBrandSession(request.cookies.get(BRAND_SESSION_COOKIE)?.value);
  if (!sessionBrandId) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Datenbank nicht verfügbar.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Ungültige Anfrage.' }, { status: 400 });
  }

  const creatorIds = Array.isArray(body.creatorIds)
    ? body.creatorIds.map((id) => cleanText(id, 40)).filter(Boolean)
    : [];

  if (creatorIds.length === 0) {
    return NextResponse.json(
      { success: false, error: 'Bitte wähle mindestens einen Creator zum Einladen aus.' },
      { status: 400 },
    );
  }

  try {
    const sql = getDatabase();
    const access = await resolveCampaignOwnerBrandId(sql, sessionBrandId, params.id);
    if (!access) {
      return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
    }
    const result = await inviteCreatorsToCampaign(sql, access.ownerBrandId, params.id, creatorIds);
    if (!result) {
      return NextResponse.json({ success: false, error: 'Kampagne nicht gefunden.' }, { status: 404 });
    }
    if (result.draftBlocked) {
      return NextResponse.json(
        {
          success: false,
          code: 'campaign_draft_unfunded',
          error: 'Bitte reserviere zuerst das Kampagnen-Budget und aktiviere die Kampagne, bevor du Creator einlädst.',
        },
        { status: 400 },
      );
    }

    let emailedCount = 0;
    let reachableEmailCount = 0;
    if (result.newlyInvitedCreatorIds.length > 0) {
      try {
        const invitedRows = (await sql.query(
          `SELECT COALESCE(NULLIF(p.display_name, ''), 'Creator') AS name, pc.email
           FROM creator_profiles p
           JOIN creator_private_contacts pc ON pc.creator_id = p.id
           WHERE p.id = ANY($1::uuid[])
             AND pc.email IS NOT NULL AND pc.email <> ''
             AND pc.project_notifications_enabled = true
             AND pc.notification_paused_at IS NULL`,
          [result.newlyInvitedCreatorIds],
        )) as unknown as Array<{ name: string; email: string }>;
        reachableEmailCount = invitedRows.length;

        const deliveryResults = await Promise.allSettled(
          invitedRows.map((c) => {
            const mail = buildCreatorInvitedNotification({
              creatorName: String(c.name || 'Creator'),
              brandName: result.campaign.brandDisplayName,
              campaignTitle: result.campaign.title,
              compensationSummary: result.campaign.compensationSummary,
              deliverables: result.campaign.deliverables,
              maxPayoutPerCreatorEur: result.campaign.maxPayoutPerCreatorEur,
              deadline: result.campaign.deadline,
              descriptionPreview: result.campaign.descriptionPreview,
            });
            return sendCampaignNotificationEmail({
              to: String(c.email),
              ...mail,
              category: 'creator_campaign_invited',
              audience: 'creator',
            });
          }),
        );
        emailedCount = deliveryResults.filter((r) => r.status === 'fulfilled' && r.value === true).length;
      } catch (notifyErr) {
        console.error(
          'Campaign invite creator notifications failed:',
          notifyErr instanceof Error ? notifyErr.message : 'unknown',
        );
      }
    }

    const previewMail = buildCreatorInvitedNotification({
      creatorName: 'Vorname',
      brandName: result.campaign.brandDisplayName,
      campaignTitle: result.campaign.title,
      compensationSummary: result.campaign.compensationSummary,
      deliverables: result.campaign.deliverables,
      maxPayoutPerCreatorEur: result.campaign.maxPayoutPerCreatorEur,
      deadline: result.campaign.deadline,
      descriptionPreview: result.campaign.descriptionPreview,
    });

    return NextResponse.json({
      success: true,
      campaignPublicId: result.campaign.publicId,
      invitedCount: result.invitedCount,
      emailedCount,
      skippedNotificationsCount: Math.max(0, result.invitedCount - reachableEmailCount),
      alreadyInCampaignCount: result.alreadyInCampaignCount,
      mailPreview: {
        from: 'UGC VZ <hi@ugc-vz.de>',
        subject: previewMail.subject,
        portalUrl: 'https://ugc-vz.de/konto/kampagnen',
        brandName: result.campaign.brandDisplayName,
        campaignTitle: result.campaign.title,
        compensationSummary: result.campaign.compensationSummary,
        deliverables: result.campaign.deliverables,
        maxPayoutPerCreatorEur: result.campaign.maxPayoutPerCreatorEur ?? null,
        deadline: result.campaign.deadline || '',
      },
    });
  } catch (error) {
    console.error('Campaign creator invite failed:', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json(
      { success: false, error: 'Einladungen konnten gerade nicht gespeichert werden.' },
      { status: 500 },
    );
  }
}
