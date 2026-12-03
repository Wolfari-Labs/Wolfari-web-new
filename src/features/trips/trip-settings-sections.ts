import type { Trip } from './trips-repository';

export type TripSettingsSection = 'details' | 'members' | 'manage';

/**
 * What the trip settings window offers this person. Details, members and the lifecycle commands
 * are the Owner's; an archived trip can no longer be edited, only reopened or deleted.
 */
export function settingsSections(trip: Trip): TripSettingsSection[] {
  if (trip.current_membership.role !== 'OWNER') return [];
  return trip.archived_at ? ['manage'] : ['details', 'members', 'manage'];
}
