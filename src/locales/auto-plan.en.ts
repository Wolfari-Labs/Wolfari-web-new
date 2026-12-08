import type { autoPlanVi } from './auto-plan.vi';

/** Drafting the itinerary from the picked places (aiPlanner flag), English. */
export const autoPlanEn: typeof autoPlanVi = {
  open: 'Plan it for me',
  title: 'Plan the itinerary for me',
  description:
    'Puts the picked places that no activity visits yet on the emptiest days, in route order. Untick what you do not want.',
  pace: 'Pace',
  paces: { relaxed: 'Relaxed', balanced: 'Balanced', packed: 'Packed' },
  perDay: '{{count}} stops a day',
  day: 'Day {{day}} · {{date}}',
  noPlaces: 'No places yet. Add destinations on the Route or Explore tab first.',
  allPlanned: 'Every place is already planned, or the days are full at this pace.',
  visit: 'Visit {{place}}',
  note: 'This draft is made on your device from the places the group picked. Each stop becomes a two-hour activity you can edit later.',
  add_one: 'Add {{count}} activity',
  add_other: 'Add {{count}} activities',
  adding: 'Adding…',
  added_one: 'Added {{count}} activity to the itinerary.',
  added_other: 'Added {{count}} activities to the itinerary.',
};
