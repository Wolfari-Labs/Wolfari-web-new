import {
  activityDate,
  dayOrder,
  localDate,
  localTime,
  tripDates,
} from '@/features/plan/itinerary-model';
import type { Activity, Plan } from '@/features/plan/plan-repository';
import type { Cell, Sheet } from '@/lib/xlsx';
import type { Trip } from './trips-repository';

export interface SheetLabels {
  sheets: { itinerary: string; places: string; packing: string; outfits: string };
  itinerary: string[];
  places: string[];
  packing: string[];
  outfits: string[];
  unscheduled: string;
  done: string;
  todo: string;
  wholeTrip: string;
  date: (day: string) => string;
  type: (code: string) => string;
  member: (membershipId: string) => string;
}

const number = (value: string | null): Cell =>
  value?.trim() && Number.isFinite(Number(value)) ? Number(value) : null;

/** The current plan as sheets: what the PDF holds, in cells. Fund figures never leave the app. */
export function planSheets(
  trip: Pick<Trip, 'start_at' | 'end_at' | 'timezone'>,
  plan: Plan,
  labels: SheetLabels,
): Sheet[] {
  const zone = trip.timezone;
  const places = new Map(plan.selected_locations.map((place) => [place.id, place]));
  const activities = new Map(plan.activities.map((item) => [item.id, item]));
  const byDay = new Map<string | null, Activity[]>(tripDates(trip).map((day) => [day, []]));
  for (const item of plan.activities) {
    const day = activityDate(item, zone);
    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }
  const days = [...byDay].sort(([a], [b]) =>
    a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b),
  );
  const status = (value: 'TODO' | 'COMPLETED') =>
    value === 'COMPLETED' ? labels.done : labels.todo;
  const moment = (at: string | null) =>
    at && `${labels.date(localDate(at, zone))} ${localTime(at, zone)}`;

  return [
    {
      name: labels.sheets.itinerary,
      widths: [22, 9, 9, 36, 16, 32, 42, 40, 12],
      header: labels.itinerary,
      rows: days.flatMap(([day, list]) =>
        dayOrder(list).map((item) => {
          const place = item.selected_location_id ? places.get(item.selected_location_id) : null;
          return [
            day ? labels.date(day) : labels.unscheduled,
            item.starts_at && localTime(item.starts_at, zone),
            item.ends_at && localTime(item.ends_at, zone),
            item.title,
            labels.type(item.activity_type),
            place?.name ?? null,
            place?.address ?? null,
            item.description,
            status(item.status),
          ];
        }),
      ),
    },
    {
      name: labels.sheets.places,
      widths: [36, 50, 13, 13],
      header: labels.places,
      rows: plan.selected_locations.map((place) => [
        place.name,
        place.address,
        number(place.latitude),
        number(place.longitude),
      ]),
    },
    {
      name: labels.sheets.packing,
      widths: [34, 10, 12, 18, 22, 24, 36, 12],
      header: labels.packing,
      rows: plan.packing_items.map((item) => [
        item.name,
        number(item.quantity),
        item.unit,
        item.category,
        item.assigned_member_id && labels.member(item.assigned_member_id),
        moment(item.due_at),
        item.note,
        status(item.status),
      ]),
    },
    {
      name: labels.sheets.outfits,
      widths: [34, 34, 50],
      header: labels.outfits,
      rows: plan.dress_codes.map((item) => [
        item.scope_type === 'DAY' && item.plan_date
          ? labels.date(item.plan_date)
          : ((item.activity_id && activities.get(item.activity_id)?.title) ?? null) ||
            labels.wholeTrip,
        item.label,
        item.description,
      ]),
    },
  ];
}
