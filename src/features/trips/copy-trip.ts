import {
  activityDate,
  byPosition,
  localDate,
  localTime,
  tripDates,
  zonedInstant,
} from '@/features/plan/itinerary-model';
import type { Activity, Location, Plan, PlanRepository } from '@/features/plan/plan-repository';
import { isApiError } from '@/lib/api/client';
import { addDays, dayCount } from './trip-calendar-model';
import type { Trip } from './trips-repository';

/** The trip being duplicated, read once: a retry must repeat the very same copy. */
export interface TripSource {
  trip: Trip;
  plan: Plan;
}
const PACKING_BATCH = 50;

/** First and last day, both included. */
export const tripLength = (trip: Trip) => tripDates(trip).length;

const degrees = (value: string | null) => (value?.trim() ? Number(value).toFixed(6) : null);
const instant = (value: string | null | undefined) => (value ? Date.parse(value) : null);
const text = (value: string | null | undefined) => value?.trim() || null;

/** Removes and returns the first match, so two equal items need two equal copies. */
function take<T>(items: T[], matches: (item: T) => boolean) {
  const index = items.findIndex(matches);
  return index < 0 ? undefined : items.splice(index, 1)[0];
}

/**
 * Fills a newly created trip with the places, activities, outfits and packing of another one, moved
 * by whole days to the new start. People, the fund, what was ticked off, reminders and polls belong
 * to the old trip and stay there.
 *
 * Every step first looks for what an earlier attempt already saved (a lost response can hide a
 * successful write), so trying again only adds what is missing and never touches other edits.
 */
export async function copyTrip(
  repository: PlanRepository,
  target: Trip,
  startDate: string,
  source: TripSource,
) {
  const tripId = target.id;
  const zone = source.trip.timezone;
  const shift = dayCount(localDate(source.trip.start_at, zone), startDate) - 1;
  const moveDay = (day: string | null) => day && addDays(day, shift);
  // Move the clock on the wall, not the instant: 08:00 stays 08:00 across daylight saving.
  const moveInstant = (at: string | null) =>
    at && zonedInstant(addDays(localDate(at, zone), shift), localTime(at, zone), target.timezone);

  let current = await repository.get(tripId);
  if (!current.permissions.can_edit) throw new Error('This trip does not allow edits');
  let version = current.plan_version;

  const placeIds = new Map<string, string>();
  const samePlace = (item: Location, place: Location) =>
    (place.provider_place_id !== null &&
      item.provider === place.provider &&
      item.provider_place_id === place.provider_place_id) ||
    (item.name.trim() === place.name.trim() &&
      degrees(item.latitude) === degrees(place.latitude) &&
      degrees(item.longitude) === degrees(place.longitude));

  if (current.capabilities.locations_write) {
    const saved = [...current.selected_locations];
    for (const place of source.plan.selected_locations) {
      let copy = take(saved, (item) => samePlace(item, place));
      if (!copy && place.provider_place_id) {
        // A place from the catalogue keeps its photo, opening hours and source this way.
        const token = await repository.getPlace(tripId, place.provider_place_id).then(
          (found) => found.selection_token,
          (error: unknown) => {
            // The catalogue no longer has it: a plain pin below keeps the itinerary whole.
            if (isApiError(error) && [400, 404, 422, 503].includes(error.status)) return null;
            throw error;
          },
        );
        if (token) {
          const before = new Set(current.selected_locations.map((item) => item.id));
          await repository.selectPlace(tripId, version, token);
          current = await repository.get(tripId);
          version = current.plan_version;
          copy = current.selected_locations.find(
            (item) => !before.has(item.id) && samePlace(item, place),
          );
        }
      }
      if (!copy) {
        copy = await repository.createPin(tripId, version, {
          name: place.name,
          address: place.address,
          latitude: place.latitude,
          longitude: place.longitude,
        });
        version = copy.plan_version;
        current = { ...current, selected_locations: [...current.selected_locations, copy] };
      }
      placeIds.set(place.id, copy.id);
    }
    // Places someone else added would be missing from this list; the order then stays as it is.
    if (!saved.length && placeIds.size > 1 && current.capabilities.locations_reorder)
      version = await repository.reorderLocations(tripId, version, [...placeIds.values()]);
  }

  const activityIds = new Map<string, string>();
  const savedActivities = [...current.activities];
  let position = savedActivities.length;
  for (const item of [...source.plan.activities].sort(byPosition)) {
    const day = moveDay(activityDate(item, zone));
    const input = {
      title: item.title,
      activityType: item.activity_type,
      description: item.description,
      // The API takes a time or a day, never both.
      scheduledDate: item.starts_at ? null : day,
      startsAt: moveInstant(item.starts_at),
      endsAt: moveInstant(item.ends_at),
      selectedLocationId:
        (item.selected_location_id && placeIds.get(item.selected_location_id)) || null,
      position,
    };
    const matches = (saved: Activity) =>
      saved.title.trim() === input.title.trim() &&
      saved.activity_type === input.activityType &&
      activityDate(saved, target.timezone) === day &&
      instant(saved.starts_at) === instant(input.startsAt) &&
      instant(saved.ends_at) === instant(input.endsAt) &&
      saved.selected_location_id === input.selectedLocationId;
    let copy = take(savedActivities, matches);
    if (!copy) {
      copy = await repository.createActivity(tripId, version, input);
      version = copy.plan_version;
      position++;
    }
    activityIds.set(item.id, copy.id);
  }

  if (current.capabilities.dress_codes_write) {
    const saved = [...current.dress_codes];
    for (const item of source.plan.dress_codes) {
      const input = {
        scopeType: item.scope_type,
        planDate: moveDay(item.plan_date),
        activityId: (item.activity_id && activityIds.get(item.activity_id)) || null,
        label: item.label,
        description: item.description,
      };
      if (
        take(
          saved,
          (other) =>
            other.scope_type === input.scopeType &&
            other.plan_date === input.planDate &&
            other.activity_id === input.activityId &&
            other.label.trim() === input.label.trim(),
        )
      )
        continue;
      const image =
        item.reference_image_available && current.capabilities.dress_code_images_write
          ? await repository
              .dressCodeImage(source.trip.id, item.id)
              .then((blob) =>
                repository.uploadDressCodeImage(
                  tripId,
                  new File([blob], 'outfit.jpg', { type: 'image/jpeg' }),
                ),
              )
              // The outfit is worth copying without its reference photo.
              .catch(() => null)
          : null;
      const copy = await repository.createDressCode(tripId, version, {
        ...input,
        ...(image ? { referenceImageId: image } : {}),
      });
      version = copy.plan_version;
    }
  }

  if (current.capabilities.packing_write) {
    const saved = [...current.packing_items];
    const missing = source.plan.packing_items
      .map((item) => ({
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        note: item.note,
        category: item.category,
        dueAt: moveInstant(item.due_at),
        assignedMemberId: null,
      }))
      .filter(
        (item) =>
          !take(
            saved,
            (other) =>
              other.name.trim() === item.name.trim() &&
              Number(other.quantity) === Number(item.quantity) &&
              text(other.category) === text(item.category) &&
              text(other.unit) === text(item.unit) &&
              instant(other.due_at) === instant(item.dueAt),
          ),
      );
    for (let from = 0; from < missing.length; from += PACKING_BATCH)
      version = await repository.createPackingBatch(
        tripId,
        version,
        missing.slice(from, from + PACKING_BATCH),
      );
  }
}
