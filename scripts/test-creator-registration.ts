import assert from 'node:assert/strict';
import { buildCreatorVerificationEmail } from '../app/lib/creator-registration-email';
import {
  buildSocialProfileUrl,
  calculateReach,
  normalizeWebUrls,
  socialHandle,
  socialPlatform,
} from '../app/lib/creator-registration';

const urls = normalizeWebUrls([
  'https://www.instagram.com/beispiel/?utm_source=qr',
  'www.tiktok.com/@beispiel?_t=tracking',
  'javascript:alert(1)',
]);

assert.equal(urls.length, 2);
assert.equal(urls[0], 'https://www.instagram.com/beispiel/');
assert.equal(urls[1], 'https://www.tiktok.com/@beispiel');
assert.equal(socialPlatform(urls[0]), 'instagram');
assert.equal(calculateReach('Instagram 10.400, TikTok 2,5k'), 12_900);

const ytUrls = normalizeWebUrls([
  'https://www.youtube.com/@diggiliggi43',
  'youtube.com/@diggiliggi43',
  'youtu.be/dQw4w9WgXcQ',
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
]);
assert.equal(ytUrls.length, 4);
assert.equal(ytUrls[0], 'https://www.youtube.com/@diggiliggi43');
assert.equal(ytUrls[1], 'https://youtube.com/@diggiliggi43');
assert.equal(ytUrls[2], 'https://youtu.be/dQw4w9WgXcQ');
assert.equal(ytUrls[3], 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
assert.equal(socialPlatform(ytUrls[0]), 'youtube');
assert.equal(socialPlatform(ytUrls[2]), 'youtube');

assert.equal(socialHandle('https://www.youtube.com/@diggiliggi43'), 'diggiliggi43');
assert.equal(socialHandle('https://www.youtube.com/c/DiggiChannel'), 'DiggiChannel');
assert.equal(socialHandle('https://www.youtube.com/channel/UC1234567890'), 'UC1234567890');

assert.equal(buildSocialProfileUrl('youtube', '@diggiliggi43'), 'https://www.youtube.com/@diggiliggi43');
assert.equal(buildSocialProfileUrl('youtube', 'diggiliggi43'), 'https://www.youtube.com/@diggiliggi43');
assert.equal(buildSocialProfileUrl('youtube', 'https://www.youtube.com/@diggiliggi43'), 'https://www.youtube.com/@diggiliggi43');
assert.equal(buildSocialProfileUrl('youtube', 'youtube.com/@diggiliggi43'), 'https://youtube.com/@diggiliggi43');

const email = buildCreatorVerificationEmail({
  name: 'Alex <Test>',
  verificationUrl: 'https://ugc-vz.de/api/creators/verify?token=abc&safe=1',
});
assert.match(email.subject, /Bestätige/);
assert.match(email.html, /Alex/);
assert.doesNotMatch(email.html, /Alex <Test>/);
assert.match(email.html, /token=abc&amp;safe=1/);
assert.match(email.text, /24 Stunden/);

console.log('Creator registration helpers: OK');
