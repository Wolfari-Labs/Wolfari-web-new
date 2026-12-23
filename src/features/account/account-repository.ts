import type { Profile } from '@/features/auth/auth-repository';
import type { components as NotificationComponents } from '@/lib/api/generated/notification';
import { apiBlob, apiRequest } from '@/lib/api/client';
import { createWebPushAdapter, type BrowserPushAdapter } from './browser-push';

/** A push device of the account; its token is never returned. */
export type Device = NotificationComponents['schemas']['Device'];

export interface AccountSession {
  id: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string;
}

export type NotificationGroup =
  'INVITATION' | 'PLAN' | 'PACKING' | 'CONTRIBUTION' | 'CLOSURE' | 'PRICE';
export interface NotificationPreference {
  /** Global switches; a group override can never turn a channel back on. */
  push_enabled: boolean;
  email_enabled: boolean;
  group_overrides: Partial<Record<NotificationGroup, { push?: boolean; email?: boolean }>>;
  version: number;
}

export interface AppNotification {
  target?: NotificationComponents['schemas']['NotificationTarget'] | null;
  id: string;
  type: string;
  title: string;
  body: string;
  trip_id: string | null;
  source_id: string | null;
  created_at: string;
  read_at: string | null;
}
export interface NotificationPage {
  unreadCount?: number;
  items: AppNotification[];
  nextCursor: string | null;
}

/** The signed-in person's own account: profile, password, sessions and notifications. */
export interface AccountRepository {
  updateProfile(profile: Profile, change: { fullName?: string }): Promise<Profile>;
  /** Uploads a JPEG/PNG (up to 10 MB), then attaches it; null removes the avatar. */
  setAvatar(profile: Profile, file: File | null): Promise<Profile>;
  avatar(signal?: AbortSignal): Promise<Blob | null>;
  /** Revokes every session, this one included: the person signs in again afterwards. */
  changePassword(current: string, next: string): Promise<void>;
  sessions(signal?: AbortSignal): Promise<AccountSession[]>;
  revokeSession(sessionId: string): Promise<void>;
  preferences(signal?: AbortSignal): Promise<NotificationPreference>;
  savePreferences(next: NotificationPreference): Promise<NotificationPreference>;
  notifications(
    options: { unread?: boolean; cursor?: string | null; limit?: number },
    signal?: AbortSignal,
  ): Promise<NotificationPage>;
  markAllRead(newestId: string): Promise<void>;
  markRead(id: string): Promise<AppNotification>;
  /**
   * Registers this browser's push token (platform WEB), or re-binds it to this account and
   * session. 409 when the token belongs to someone else and cannot be taken over.
   */
  registerDevice(token: string): Promise<Device>;
  /** Unbinds a device from this account. */
  removeDevice(deviceId: string): Promise<void>;
  /** This browser's Web Push support: permission, service worker and subscription. */
  readonly browserPush: BrowserPushAdapter;
}

export function createApiAccountRepository(): AccountRepository {
  return {
    browserPush: createWebPushAdapter(),
    async registerDevice(token) {
      const { data } = await apiRequest<Device>('/me/devices', {
        method: 'POST',
        body: { platform: 'WEB', token },
      });
      return data;
    },
    async removeDevice(deviceId) {
      await apiRequest(`/me/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' });
    },
    async updateProfile(profile, change) {
      const { data } = await apiRequest<Profile>('/me', {
        method: 'PATCH',
        body: {
          expected_version: profile.version,
          ...(change.fullName !== undefined ? { full_name: change.fullName.trim() } : {}),
        },
      });
      return data;
    },
    async setAvatar(profile, file) {
      let key: string | null = null;
      if (file) {
        const form = new FormData();
        form.append('file', file);
        const upload = await apiRequest<{ object_key: string }>('/me/avatar', {
          method: 'POST',
          body: form,
        });
        key = upload.data.object_key;
      }
      const { data } = await apiRequest<Profile>('/me', {
        method: 'PATCH',
        body: { expected_version: profile.version, avatar_object_key: key },
      });
      return data;
    },
    async avatar(signal) {
      try {
        return await apiBlob('/me/avatar', { signal });
      } catch {
        return null;
      }
    },
    async changePassword(current, next) {
      await apiRequest('/me/password-change', {
        method: 'POST',
        body: { current_password: current, new_password: next },
        // A wrong password is also a 401. Never replay the submitted credentials.
        skipRefresh: true,
      });
    },
    async sessions(signal) {
      const items: AccountSession[] = [];
      let cursor: string | null = null;
      do {
        const { data }: { data: { items: AccountSession[]; next_cursor: string | null } } =
          await apiRequest('/me/sessions', { query: { limit: 50, cursor }, signal });
        items.push(...data.items);
        cursor = data.next_cursor;
      } while (cursor && items.length < 200);
      return items;
    },
    async revokeSession(sessionId) {
      await apiRequest(`/me/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
    },
    async preferences(signal) {
      return (await apiRequest<NotificationPreference>('/me/notification-preferences', { signal }))
        .data;
    },
    async savePreferences(next) {
      const { data } = await apiRequest<NotificationPreference>('/me/notification-preferences', {
        method: 'PUT',
        body: {
          push_enabled: next.push_enabled,
          email_enabled: next.email_enabled,
          group_overrides: next.group_overrides,
          expected_version: next.version,
        },
      });
      return data;
    },
    async notifications({ unread, cursor, limit = 20 }, signal) {
      const result = await apiRequest<AppNotification[]>('/me/notifications', {
        query: { limit, cursor, unread },
        signal,
      });
      const next = result.meta.next_cursor;
      return {
        items: result.data,
        nextCursor: typeof next === 'string' ? next : null,
        unreadCount:
          typeof result.meta.unread_count === 'number' ? result.meta.unread_count : undefined,
      };
    },
    async markAllRead(newestId) {
      await apiRequest('/me/notifications/read-all', {
        method: 'POST',
        body: { up_to_notification_id: newestId },
      });
    },
    async markRead(id) {
      return (
        await apiRequest<AppNotification>(`/me/notifications/${encodeURIComponent(id)}/read`, {
          method: 'PATCH',
        })
      ).data;
    },
  };
}
