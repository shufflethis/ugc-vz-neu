// Separate quote for a managed production. No marketplace wallet or campaign fee.
export const VIDEO_PRICE_EUR = 700;
export const MANAGED_PRICE = `ab ${VIDEO_PRICE_EUR} € netto pro Video`;

export function productionEstimate(count: number) {
  if (count >= 10) return 'Individuelles Angebot';
  return `ab ${(count * VIDEO_PRICE_EUR).toLocaleString('de-DE')} € netto`;
}

export const productionOffer = {
  '@type': 'Offer',
  url: 'https://ugc-vz.de/preise#videopakete',
  itemOffered: {
    '@type': 'Service',
    name: 'Betreute UGC-Videoproduktion mit famefact',
    description: 'Casting, Briefing, Konzept, Dreh, Schnitt, Qualitätskontrolle, eine Korrekturrunde und 90 Tage Werberechte.',
  },
  priceSpecification: {
    '@type': 'UnitPriceSpecification',
    minPrice: VIDEO_PRICE_EUR,
    priceCurrency: 'EUR',
    unitText: 'Video',
    valueAddedTaxIncluded: false,
  },
};
