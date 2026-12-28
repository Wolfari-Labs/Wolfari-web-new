import { useEffect, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { useSession } from '@/features/auth/session';
import type {
  AppNotification,
  NotificationPage,
  NotificationPreference,
} from './account-repository';

export const accountKeys = {
  all: ['account'] as const,
  avatar: (userId: string | undefined, version: number) =>
    ['account', 'avatar', userId, version] as const,
  sessions: ['account', 'sessions'] as const,
  preferences: ['account', 'notification-preferences'] as const,
  notifications: (filter: 'all' | 'unread') => ['account', 'notifications', filter] as const,
  unread: ['account', 'notifications', 'unread-count'] as const,
};

/** The private avatar as an object URL (revoked when it changes); null without one. */
export function useMyAvatarUrl() {
  const { account } = useRepositories();
  const { profile } = useSession();
  const query = useQuery({
    queryKey: accountKeys.avatar(profile?.id, profile?.version ?? 0),
    queryFn: ({ signal }) => account.avatar(signal),
    enabled: Boolean(profile?.avatar),
    staleTime: Infinity,
  });
  return useAvatarUrl(profile?.avatar ? query.data : null);
}

/** Only expose the URL of the current blob, even during a profile or membership change. */
export function useAvatarUrl(blob: Blob | null | undefined) {
  const [image, setImage] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const preview = new Image();
    preview.onload = () => setImage({ blob, url });
    preview.src = url;
    return () => {
      preview.onload = null;
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  return image && image.blob === blob ? image.url : null;
}

export function useSessions() {
  const { account } = useRepositories();
  return useQuery({
    queryKey: accountKeys.sessions,
    queryFn: ({ signal }) => account.sessions(signal),
  });
}

export function usePreferences() {
  const { account } = useRepositories();
  return useQuery({
    queryKey: accountKeys.preferences,
    queryFn: ({ signal }) => account.preferences(signal),
  });
}

export function useSavePreferences() {
  const { account } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (next: NotificationPreference) => account.savePreferences(next),
    onSuccess: (saved) => queryClient.setQueryData(accountKeys.preferences, saved),
    onError: () => queryClient.invalidateQueries({ queryKey: accountKeys.preferences }),
  });
}

/** Unread count for the bell, refreshed every minute while the app is open. */
export function useUnreadCount() {
  const { account } = useRepositories();
  return useQuery({
    queryKey: accountKeys.unread,
    queryFn: async ({ signal }) => {
      const page = await account.notifications({ unread: true, limit: 100 }, signal);
      return {
        count: page.unreadCount ?? page.items.length,
        more: page.unreadCount === undefined && page.nextCursor !== null,
      };
    },
    refetchInterval: 60_000,
  });
}

export function useNotifications(filter: 'all' | 'unread', limit = 20) {
  const { account } = useRepositories();
  return useInfiniteQuery({
    queryKey: [...accountKeys.notifications(filter), limit],
    queryFn: ({ pageParam, signal }) =>
      account.notifications(
        { unread: filter === 'unread' ? true : undefined, cursor: pageParam, limit },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page: NotificationPage) => page.nextCursor,
  });
}

/** "All" includes unpaged items, but never ones received after opening the list. */
export function useMarkRead() {
  const { account } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AppNotification | { newestId: string }) => {
      if ('newestId' in input) await account.markAllRead(input.newestId);
      else if (!input.read_at) await account.markRead(input.id);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['account', 'notifications'] }),
  });
}
