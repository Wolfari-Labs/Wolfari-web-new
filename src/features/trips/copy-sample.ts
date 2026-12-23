import type { PlanRepository } from '@/features/plan/plan-repository';
import type { SampleItinerary } from './sample-itineraries';
import { addDays } from './trip-calendar-model';

/**
 * Only a newly created trip can be a target. On retry, inspect the committed prefix first:
 * a lost response can mean a write succeeded, even though it looked like a failure.
 * Never overwrite a collaborator's edits to repair a partial import.
 */
export async function copySample(
  plan: PlanRepository,
  tripId: string,
  startDate: string,
  sample: SampleItinerary,
) {
  const current = await plan.get(tripId);
  if (!current.permissions.can_edit || !current.capabilities.locations_write)
    throw new Error('This trip does not allow itinerary edits');
  const visits = sample.days.flatMap((stops, day) =>
    stops.map((stop) => ({ ...stop, date: addDays(startDate, day) })),
  );
  const pins = current.selected_locations;
  const activities = [...current.activities].sort((a, b) => a.position - b.position);
  const matches = (index: number) => {
    const stop = visits[index];
    const pin = pins[index];
    return (
      stop &&
      pin &&
      pin.source === 'MANUAL' &&
      pin.name === stop.name &&
      Number(pin.latitude) === stop.latitude &&
      Number(pin.longitude) === stop.longitude
    );
  };
  if (
    pins.length > visits.length ||
    pins.length < activities.length ||
    pins.length > activities.length + 1 ||
    pins.some((_, i) => !matches(i)) ||
    activities.some(
      (activity, i) =>
        activity.selected_location_id !== pins[i]?.id ||
        activity.title !== visits[i]?.title ||
        activity.activity_type !== visits[i]?.activityType ||
        activity.scheduled_date !== visits[i]?.date ||
        activity.position !== i,
    )
  )
    throw new Error('The trip was edited outside this import');

  let version = current.plan_version;
  const route = pins.map((pin) => pin.id);
  for (const [position, stop] of visits.entries()) {
    if (position < activities.length) continue;
    let locationId = route[position];
    if (!locationId) {
      const pin = await plan.createPin(tripId, version, {
        name: stop.name,
        latitude: String(stop.latitude),
        longitude: String(stop.longitude),
        address: null,
      });
      version = pin.plan_version;
      locationId = pin.id;
      route.push(pin.id);
    }
    const activity = await plan.createActivity(tripId, version, {
      title: stop.title,
      activityType: stop.activityType,
      scheduledDate: stop.date,
      startsAt: null,
      endsAt: null,
      selectedLocationId: locationId,
      position,
    });
    version = activity.plan_version;
  }
  // On servers without separate ordering the pins already follow their insertion order.
  if (current.capabilities.locations_reorder) await plan.reorderLocations(tripId, version, route);
}
