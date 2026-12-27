import type { prepareVi } from './prepare.vi';

/** Getting ready before a trip (overview), English. */
export const prepareEn: typeof prepareVi = {
  title: 'Before you go',
  doneLabel: 'done',
  steps: { packing: 'Your packing', dress: 'Dress code' },
  packing: '{{packed}}/{{total}} of your items packed',
  packingNone: 'No list yet',
  packingNoneMine: 'Nothing assigned to you yet',
  dress_one: '{{count}} dress code',
  dress_other: '{{count}} dress codes',
  dressNone: 'Not agreed yet',
  weatherLater_one: 'Weather forecast available in {{count}} day',
  weatherLater_other: 'Weather forecast available in {{count}} days',
};
