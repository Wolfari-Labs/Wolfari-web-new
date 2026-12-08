import type { prepareVi } from './prepare.vi';

/** Getting ready before a trip (overview), English. */
export const prepareEn: typeof prepareVi = {
  title: 'Before you go',
  intro:
    'What is worth finishing before the trip. Packing and dress code ideas follow the itinerary and the weather; add only the ones you pick.',
  ready: '{{ready}}/{{total}} ready',
  doneLabel: 'done',
  todoLabel: 'to do',
  steps: {
    itinerary: 'Itinerary',
    packing: 'Your packing',
    dress: 'Dress code',
    weather: 'Weather',
  },
  itinerary: '{{planned}}/{{total}} days have activities',
  packing: '{{packed}}/{{total}} of your items packed',
  packingNone: 'No packing list yet',
  packingNoneMine: 'Nothing assigned to you yet',
  dress_one: '{{count}} dress code',
  dress_other: '{{count}} dress codes',
  dressNone: 'No dress code agreed yet',
  weatherReady: 'The forecast covers the trip',
  weatherLater_one: 'Forecast available in {{count}} day',
  weatherLater_other: 'Forecast available in {{count}} days',
};
