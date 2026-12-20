import type { Trip } from './trips-repository';

// Keep only the original names, scoped to this tab, trip and member. Search tokens
// are short-lived, user-specific and must never be persisted.
const key = (trip: Trip) =>
  `wolfari.pending-destinations.${trip.current_membership.user_id}.${trip.id}`;

export function rememberDestinations(trip: Trip, names: string[]) {
  try {
    sessionStorage.setItem(key(trip), JSON.stringify(names));
  } catch {
    // History state still carries the original names if storage is unavailable.
  }
}

export function pendingDestinations(trip: Trip, fallback: string[] = []): string[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key(trip)) ?? 'null');
    if (Array.isArray(value) && value.every((name) => typeof name === 'string')) return value;
  } catch {
    // Ignore malformed or inaccessible storage.
  }
  return fallback;
}
