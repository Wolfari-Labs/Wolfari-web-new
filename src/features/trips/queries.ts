import { useRef } from 'react';
import {
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { isApiError, newIdempotencyKey } from '@/lib/api/client';
import {
  tripRange,
  type CreateTripInput,
  type LifecycleChange,
  type NewReminder,
  type Reminder,
  type Trip,
  type TripChange,
} from './trips-repository';

export const tripKeys = {
  all: ['trips'] as const,
  list: () => [...tripKeys.all, 'list'] as const,
  overlaps: () => [...tripKeys.all, 'overlaps'] as const,
  archived: () => [...tripKeys.all, 'archived'] as const,
  detail: (tripId: string) => [...tripKeys.all, 'detail', tripId] as const,
  reminders: (tripId: string) => [...tripKeys.all, 'detail', tripId, 'reminders'] as const,
};

export function useTripStats() {
  const { trips } = useRepositories();
  const stats = trips.stats;
  return useQuery({
    queryKey: [...tripKeys.list(), 'stats'],
    queryFn: stats ? ({ signal }) => stats(signal) : skipToken,
    retry: false,
    staleTime: 0,
  });
}

export function useTripRecap(trip: Trip, planVersion?: number) {
  const { trips } = useRepositories();
  const recap = trips.recap;
  return useQuery({
    queryKey: [...tripKeys.detail(trip.id), 'recap', planVersion, trip.membership_revision],
    queryFn:
      recap && planVersion !== undefined ? ({ signal }) => recap(trip.id, signal) : skipToken,
    retry: false,
  });
}

export function useTripList() {
  const { trips } = useRepositories();
  return useInfiniteQuery({
    queryKey: tripKeys.list(),
    queryFn: ({ pageParam, signal }) =>
      trips.list({ ...(pageParam ? { cursor: pageParam } : {}), signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

/** Archived trips: the API lists them only when asked for that lifecycle. */
export function useArchivedTrips(enabled = true) {
  const { trips } = useRepositories();
  return useInfiniteQuery({
    enabled,
    queryKey: tripKeys.archived(),
    queryFn: ({ pageParam, signal }) =>
      trips.list({ lifecycle: 'ARCHIVED', ...(pageParam ? { cursor: pageParam } : {}), signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

/**
 * Your trips that share days with the given dates (YYYY-MM-DD, last day included), for a clash
 * warning; `excludeId` leaves out the trip being edited.
 */
export function useTripOverlaps(
  startDate: string,
  endDate: string,
  excludeId?: string,
  timeZone?: string,
) {
  const { trips } = useRepositories();
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate);
  const days = valid ? (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1 : 0;
  const ready = valid && days > 0 && days <= 400;
  const query = useQuery({
    queryKey: [...tripKeys.overlaps(), startDate, endDate, timeZone] as const,
    queryFn: async ({ signal }) => {
      // Date pickers can update both ends in succession. Only submit the settled window.
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 200);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(signal.reason);
          },
          { once: true },
        );
      });
      const window = tripRange(startDate, endDate, timeZone);
      return trips.list({
        limit: 20,
        overlaps: { from: window.start_at, to: window.end_at },
        signal,
      });
    },
    enabled: ready,
    staleTime: 30_000,
    retry: false,
    retryOnMount: false,
  });
  return {
    items:
      ready && !query.isError
        ? (query.data?.items ?? []).filter((trip) => trip.id !== excludeId)
        : [],
    more: Boolean(query.data?.nextCursor),
    unavailable: days > 400 || (ready && query.isError),
  };
}

export function useTrip(tripId: string) {
  const { trips } = useRepositories();
  return useQuery({
    queryKey: tripKeys.detail(tripId),
    queryFn: ({ signal }) => trips.get(tripId, signal),
  });
}

export function useTripCover(id: string, available: boolean) {
  const { trips } = useRepositories();
  return useQuery({
    queryKey: [...tripKeys.detail(id), 'cover'],
    queryFn: ({ signal }) => trips.cover(id, signal),
    enabled: available,
    retry: false,
    staleTime: 300_000,
  });
}

export function useTripMembers(id: string) {
  const { trips } = useRepositories();
  return useQuery({
    queryKey: [...tripKeys.detail(id), 'members'],
    queryFn: ({ signal }) => trips.members(id, signal),
    retry: false,
    staleTime: 60_000,
  });
}

export function useTripPlaces(id: string) {
  const { trips } = useRepositories();
  return useQuery({
    queryKey: [...tripKeys.detail(id), 'places'],
    queryFn: ({ signal }) => trips.places(id, signal),
    retry: false,
    staleTime: 60_000,
  });
}

export function useCreateTrip() {
  const { trips } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTripInput) => trips.create(input),
    onSuccess: (trip) => {
      queryClient.setQueryData(tripKeys.detail(trip.id), trip);
      void queryClient.invalidateQueries({ queryKey: tripKeys.list() });
      void queryClient.invalidateQueries({ queryKey: tripKeys.overlaps(), refetchType: 'none' });
    },
  });
}

/** Saves trip details or its cover, then refreshes the trip everywhere it is shown. */
export function useTripSettings(tripId: string) {
  const { trips } = useRepositories();
  const queryClient = useQueryClient();
  const refresh = (trip: Trip) => {
    queryClient.setQueryData(tripKeys.detail(trip.id), trip);
    void queryClient.invalidateQueries({ queryKey: tripKeys.all });
    // New dates can move days in the plan.
    void queryClient.invalidateQueries({ queryKey: ['plan', trip.id] });
  };
  const update = useMutation({
    mutationFn: ({ trip, change }: { trip: Trip; change: TripChange }) =>
      trips.update(trip, change),
    onSuccess: refresh,
    onError: () => queryClient.invalidateQueries({ queryKey: tripKeys.detail(tripId) }),
  });
  const cover = useMutation({
    mutationFn: (file: File | null) =>
      file ? trips.uploadCover(tripId, file) : trips.removeCover(tripId),
    onSuccess: refresh,
  });
  return { update, cover };
}

/**
 * Archive, reopen, delete or hand over a trip, against the revisions of the trip on screen.
 * A request whose outcome is unknown (network or server failure) keeps its request id, so trying
 * again replays the same command instead of running a second one.
 */
export function useTripLifecycle(tripId: string) {
  const { trips } = useRepositories();
  const queryClient = useQueryClient();
  const requestId = useRef<string | null>(null);
  return useMutation({
    mutationFn: (change: LifecycleChange) => {
      const trip = queryClient.getQueryData<Trip>(tripKeys.detail(tripId));
      if (!trip) throw new Error('Trip not loaded');
      requestId.current ??= newIdempotencyKey();
      return trips.manage(trip, change, requestId.current);
    },
    onSuccess: (result) => {
      requestId.current = null;
      if (result.deleted) {
        // The page leaves the trip; its cached detail is dropped once nothing shows it.
        void queryClient.invalidateQueries({ queryKey: tripKeys.list() });
        void queryClient.invalidateQueries({ queryKey: tripKeys.archived() });
        void queryClient.invalidateQueries({ queryKey: tripKeys.overlaps(), refetchType: 'none' });
        return;
      }
      // Roles, permissions, invitations and what can be edited all change: read everything again.
      void queryClient.invalidateQueries({ queryKey: tripKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['plan', tripId] });
      void queryClient.invalidateQueries({ queryKey: ['fund', tripId] });
    },
    onError: (error) => {
      // A definite answer (4xx) frees the request id; the trip is read again for fresh revisions.
      if (isApiError(error) && error.status >= 400 && error.status < 500) {
        requestId.current = null;
        void queryClient.invalidateQueries({ queryKey: tripKeys.detail(tripId) });
      }
    },
  });
}

/** Your own reminders for a trip. */
export function useReminders(tripId: string) {
  const { trips } = useRepositories();
  return useQuery({
    queryKey: tripKeys.reminders(tripId),
    queryFn: ({ signal }) => trips.reminders(tripId, signal),
    retry: false,
  });
}

/**
 * Set, cancel or move a reminder. The API cannot change a reminder's time, so moving one sets a
 * new reminder first and then cancels the old one; if that cancel fails, both are left waiting
 * and the caller is told (`cancelled: false`).
 */
export function useReminderWrites(tripId: string) {
  const { trips } = useRepositories();
  const queryClient = useQueryClient();
  const requestId = useRef<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: tripKeys.reminders(tripId) });
  // An unknown outcome keeps the request id, so trying again cannot set the reminder twice.
  const send = (input: NewReminder) => {
    requestId.current ??= newIdempotencyKey();
    return trips.createReminder(tripId, input, requestId.current);
  };
  const settle = (error: unknown) => {
    if (!error || (isApiError(error) && error.status >= 400 && error.status < 500))
      requestId.current = null;
    return refresh();
  };
  const create = useMutation({
    mutationFn: send,
    onSettled: (_data, error) => settle(error),
  });
  const cancel = useMutation({
    mutationFn: (reminderId: string) => trips.cancelReminder(tripId, reminderId),
    onSettled: refresh,
  });
  const reschedule = useMutation({
    mutationFn: async ({
      reminder,
      remindAt,
      sourceAt,
    }: {
      reminder: Reminder;
      remindAt: string;
      sourceAt: string;
    }) => {
      const created = await send({
        sourceType: reminder.source_type,
        sourceId: reminder.source_id,
        remindAt,
        sourceAt,
      });
      requestId.current = null;
      try {
        await trips.cancelReminder(tripId, reminder.id);
        return { created, cancelled: true };
      } catch {
        return { created, cancelled: false };
      }
    },
    onSettled: (_data, error) => settle(error),
  });
  return { create, cancel, reschedule };
}
