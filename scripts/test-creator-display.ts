import assert from 'node:assert/strict';
import {
  cleanCreatorCity,
  cleanIndustriesField,
  cleanSocialHandle,
  cleanSpecialTraitsField,
  dedupeSteckbriefGroups,
  extractCardTags,
  extractPlatformReaches,
  fixCreatorTypos,
  isConcreteMatchReason,
  normalizeCreatorDisplayName,
  normalizeCreatorPrice,
} from '../app/lib/creator-display';

// 1. Display names: never truncate multi-word names, strip leading @, replace bare "UGC"
assert.equal(normalizeCreatorDisplayName({ displayName: 'Next Door Diva' }), 'Next Door Diva');
assert.equal(normalizeCreatorDisplayName({ displayName: 'Neuv Beauty' }), 'Neuv Beauty');
assert.equal(normalizeCreatorDisplayName({ displayName: '@laura.creates' }), 'laura.creates');
assert.equal(
  normalizeCreatorDisplayName({ displayName: 'UGC', stageName: 'Mila Weber' }),
  'Mila Weber',
);
assert.equal(
  normalizeCreatorDisplayName({
    displayName: 'UGC Creator',
    socials: [{ platform: 'instagram', handle: 'anna.lifestyle', url: 'https://instagram.com/anna.lifestyle' }],
  }),
  'anna.lifestyle',
);
assert.equal(
  normalizeCreatorDisplayName({
    displayName: 'UGC',
    socials: [{ platform: 'tiktok', handle: 'ZGd9gMCkn', url: 'https://vm.tiktok.com/ZGd9gMCkn/' }],
  }),
  'Creator',
);

// 2. Price normalization
assert.equal(normalizeCreatorPrice('nein auf gar keinen fall'), 'Auf Anfrage');
assert.equal(normalizeCreatorPrice('Nein, Ihr?!'), 'Auf Anfrage');
assert.equal(normalizeCreatorPrice('It depends on scope and usage rights, happy to chat!'), 'Auf Anfrage');
assert.equal(normalizeCreatorPrice('/ Videoerstellung: Ab 70 €'), 'ab 70 €');
assert.equal(normalizeCreatorPrice('1 Video: 150€\n3 Videos: 400€\nRaw Footage: +30%'), 'ab 150 €');
assert.equal(normalizeCreatorPrice('150-250 € pro Video'), '150 bis 250 €');
assert.equal(normalizeCreatorPrice('Nein, ab 180 €'), 'ab 180 €');
assert.equal(normalizeCreatorPrice('250'), 'ab 250 €');
assert.equal(normalizeCreatorPrice(''), 'Auf Anfrage');

// 3. City fallback
assert.equal(cleanCreatorCity('Berlin'), 'Berlin');
assert.equal(cleanCreatorCity(''), 'DACH / Remote');
assert.equal(cleanCreatorCity(null), 'DACH / Remote');
assert.equal(cleanCreatorCity('k.A.'), 'DACH / Remote');

// 4. Broken social handles
assert.equal(cleanSocialHandle('tiktok', 'ZGd9gMCkn', 'https://vm.tiktok.com/ZGd9gMCkn/'), undefined);
assert.equal(cleanSocialHandle('tiktok', '@ZGd9gMCkn', 'https://www.tiktok.com/t/ZGd9gMCkn/'), undefined);
assert.equal(cleanSocialHandle('youtube', 'c', 'https://www.youtube.com/c'), undefined);
assert.equal(cleanSocialHandle('youtube', '@c', 'https://youtube.com/c'), undefined);
assert.equal(cleanSocialHandle('youtube', 'UC1234567890123456789012', 'https://youtube.com/channel/UC1234567890123456789012'), undefined);
assert.equal(cleanSocialHandle('instagram', 'reel', 'https://instagram.com/reel/ABC123'), undefined);
assert.equal(cleanSocialHandle('tiktok', 'annaskincare', 'https://www.tiktok.com/@annaskincare'), '@annaskincare');
assert.equal(cleanSocialHandle('instagram', '@mia.berlin', 'https://instagram.com/mia.berlin'), '@mia.berlin');

// 5. Typos & Steckbrief field cleaning
assert.equal(
  fixCreatorTypos('Produtkdemo mit Ringricht für Fasion in bester Videiqualität'),
  'Produktdemo mit Ringlicht für Fashion in bester Videoqualität',
);
assert.equal(
  cleanIndustriesField('Ich arbeite seit 3 Jahren mit Marken wie Nike, Beauty, Skincare, Kosmetik, Skincare'),
  'Beauty, Skincare, Kosmetik',
);
assert.equal(
  cleanIndustriesField('Habe bereits über 30 Kooperationen umgesetzt.'),
  '',
);
assert.equal(
  cleanSpecialTraitsField('Zweisprachig DE/EN, eigener Garten. Schreib mir gerne an test@example.de! Buch mich jetzt für 150 €.'),
  'Zweisprachig DE/EN, eigener Garten.',
);
assert.deepEqual(
  dedupeSteckbriefGroups(['Beauty', 'Beauty & Pflege', 'beauty', 'Fasion', 'Instagram Reels', 'Reels']),
  ['Beauty & Pflege', 'Fashion', 'Instagram Reels'],
);

// 6. Platform reaches & card tags
const reaches = extractPlatformReaches({
  reachText: 'Instagram: 2.400, TikTok: 12,5k',
  networks: ['https://instagram.com/test', 'https://tiktok.com/@test'],
});
assert.equal(reaches.items.length, 2);
assert.equal(reaches.items[0].reachLabel, '2,4k');
assert.equal(reaches.items[1].reachLabel, '12,5k');

const singleTotal = extractPlatformReaches({
  reachText: '',
  totalReach: 18500,
  networks: ['tiktok'],
});
assert.equal(singleTotal.items[0].reachLabel, '18,5k');

assert.deepEqual(
  extractCardTags({ categories: ['Beauty & Pflege', 'Food & Drinks', 'Mode & Schmuck', 'Reisen'], topics: 'sehr langer Text' }),
  ['Beauty & Pflege', 'Food & Drinks', 'Mode & Schmuck'],
);

// 7. Concrete match reason filtering
assert.equal(isConcreteMatchReason('Fitness als Hauptthema, wohnhaft in Berlin'), true);
assert.equal(isConcreteMatchReason('Zeigt Rallye, Motoren und Lackpolitur im Profil.'), true);
assert.equal(isConcreteMatchReason('Treffer für „skincare“, „beauty“'), false);
assert.equal(isConcreteMatchReason('Semantisch passendes Profil zur Anfrage'), false);
assert.equal(isConcreteMatchReason('Thematisch verwandtes Profil'), false);

console.log('OK: creator-display normalization, handle cleanup, typo fixes, and match reasons verified.');
