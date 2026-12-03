import type { Trip } from './trips-repository';

export type TripSettingsSection = 'details' | 'members' | 'export' | 'manage';

/**
 * What the trip settings window offers this person. Every member can export the plan; details,
 * members and the lifecycle commands are the Owner's, and an archived trip can no longer be
 * edited, only reopened or deleted.
 */
export function settingsSections(trip: Trip): TripSettingsSection[] {
  if (trip.current_membership.role !== 'OWNER') return ['export'];
  return trip.archived_at ? ['export', 'manage'] : ['details', 'members', 'export', 'manage'];
}
