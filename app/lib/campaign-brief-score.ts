import type { CampaignVisibility, CompensationModel } from '@/app/lib/brand-workspace';

export interface CampaignVoiceDraft {
  transcript: string;
  title: string;
  niche: string;
  compensationModel: CompensationModel;
  platforms: string[];
  deliverables: string;
  budgetPerVideoEur: number | null;
  tkpEur: number | null;
  totalBudgetEur: number | null;
  retainerMonthlyEur: number | null;
  retainerVideosPerMonth: number | null;
  retainerMinMonths: number | null;
  affiliateEnabled: boolean;
  affiliateRatePercent: number | null;
  discountCode: string;
  usageRights: string;
  deadline: string;
  requiresProductChoice: boolean;
  productChoicePrompt: string;
  requiredMention: string;
  requiredHashtags: string;
  briefingChecklist: string[];
  description: string;
  visibility: CampaignVisibility;
  summaryNote: string;
  usedAi: boolean;
  websiteUsed: boolean;
}

export interface BriefingScoreResult {
  score: number;
  label: string;
  nextTip: string;
}

/**
 * Client- und Server-tauglicher Gamification-Score (0-100 %) für den Kampagnen-Wizard.
 */
export function calculateBriefingQualityScore(input: {
  title: string;
  niche: string;
  platforms: string[];
  deliverables: string;
  totalBudgetEur: number | null;
  checklistCount: number;
  description: string;
}): BriefingScoreResult {
  let score = 0;
  const tips: string[] = [];

  if (input.title.trim().length >= 6) score += 20;
  else tips.push('Gib einen klaren Kampagnentitel an (+20 %)');

  if (input.platforms.length > 0) score += 15;
  else tips.push('Wähle mindestens eine Plattform (+15 %)');

  if (input.niche.trim().length >= 3) score += 10;
  else tips.push('Nenne deine Branche/Nische für besseres Creator-Matching (+10 %)');

  if (input.deliverables.trim().length >= 6) score += 15;
  else tips.push('Definiere konkrete Deliverables (+15 %)');

  if (input.totalBudgetEur !== null && input.totalBudgetEur >= 100) score += 15;
  else tips.push('Lege ein klares Budget-Limit fest (+15 %)');

  if (input.checklistCount >= 2) score += 10;
  else tips.push('Füge mindestens 2 Checklisten-Punkte hinzu (+10 %)');

  if (input.description.trim().length >= 40) score += 15;
  else tips.push('Beschreibe kurz Produkt-USP & Zielgruppe (+15 %)');

  const label =
    score >= 90
      ? 'Top-Briefing · Creator bewerben sich deutlich schneller'
      : score >= 70
        ? 'Gut aufgestellt · fast startklar'
        : score >= 45
          ? 'Guter Anfang · noch 1 bis 2 Details ergänzen'
          : 'Entwurf · fülle die nächsten Schritte aus';

  return {
    score,
    label,
    nextTip: tips[0] || 'Alle wichtigen Infos für Creator sind drin!',
  };
}
