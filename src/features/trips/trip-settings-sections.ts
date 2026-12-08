import { config } from '@/lib/config';
import type { Trip } from './trips-repository';

export type TripSettingsSection =
  'details' | 'members' | 'export' | 'share' | 'reminders' | 'manage';

/**
 * What the trip settings window offers this person. Every member can export the plan and keep
 * their own reminders; details, members, the public link (behind the `share` flag) and the
 * lifecycle commands are the Owner's. An archived trip can no longer be edited, only reopened or
 * deleted, but its Owner can still turn a public link off.
 */
export function settingsSections(trip: Trip, features = config.features): TripSettingsSection[] {
  if (trip.current_membership.role !== 'OWNER') return ['export', 'reminders'];
  const share: TripSettingsSection[] = features.share ? ['share'] : [];
  return trip.archived_at
    ? ['export', ...share, 'reminders', 'manage']
    : ['details', 'members', 'export', ...share, 'reminders', 'manage'];
}
