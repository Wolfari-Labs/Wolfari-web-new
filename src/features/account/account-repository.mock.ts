import { ApiError } from '@/lib/api/client';
import { MOCK_LOGIN, MOCK_USER } from '@/features/auth/auth-repository.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import type {
  AccountRepository,
  AccountSession,
  AppNotification,
  Device,
  NotificationPreference,
} from './account-repository';
import { createMockPushAdapter, type BrowserPushAdapter } from './browser-push';

const minutes = (count: number) => new Date(Date.now() - count * 60_000).toISOString();
let counter = 0;
const uuid = () => `a0000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

function seedNotifications(): AppNotification[] {
  const [danang, hagiang, , ninhbinh] = MOCK_TRIPS;
  const make = (
    type: string,
    title: string,
    body: string,
    tripId: string | null,
    ago: number,
    read = false,
  ): AppNotification => ({
    id: uuid(),
    type,
    title,
    body,
    trip_id: tripId,
    source_id: null,
    created_at: minutes(ago),
    read_at: read ? minutes(ago - 1) : null,
  });
  return [
    make(
      'CONTRIBUTION_REVIEW',
      'Có khoản góp quỹ chờ xác nhận',
      `Bảo An báo đã chuyển 3.000.000 ₫ vào quỹ ${danang?.name}.`,
      danang?.id ?? null,
      12,
    ),
    make(
      'CONTRIBUTION_REQUESTED',
      'Đợt thu mới',
      `Khánh Linh tạo đợt thu “Góp quỹ cuối tuần Ninh Bình”, bạn cần góp 2.000.000 ₫.`,
      ninhbinh?.id ?? null,
      95,
    ),
    make(
      'MEMBER_JOINED',
      'Thành viên mới',
      `Lan Chi đã tham gia ${hagiang?.name}.`,
      hagiang?.id ?? null,
      60 * 5,
    ),
    make(
      'ACTIVITY_REMINDER',
      'Sắp đến giờ',
      `“Chèo thuyền Tràng An” bắt đầu lúc 07:30 sáng mai.`,
      ninhbinh?.id ?? null,
      60 * 20,
      true,
    ),
    make(
      'PRICE_ALERT',
      'Giá vé giảm',
      'Vé Hà Nội – Đà Nẵng ngày 20/12 giảm còn 1.290.000 ₫.',
      danang?.id ?? null,
      60 * 30,
      true,
    ),
    make(
      'CONTRIBUTION_CONFIRMED',
      'Đã xác nhận góp quỹ',
      `Thủ quỹ đã nhận 3.000.000 ₫ của bạn cho ${danang?.name}.`,
      danang?.id ?? null,
      60 * 24 * 3,
      true,
    ),
  ];
}

/**
 * Offline account with the server's rules for versions, passwords, read state and devices.
 * `push` stands in for this browser (by default one that asks and is allowed).
 */
export function createMockAccountRepository(
  options: { push?: BrowserPushAdapter } = {},
): AccountRepository {
  let profile = { ...MOCK_USER };
  const devices = new Map<string, { token: string; device: Device }>();
  let avatar: Blob | null = null;
  let password: string = MOCK_LOGIN.password;
  let sessions: AccountSession[] = [
    {
      id: uuid(),
      created_at: minutes(30),
      last_used_at: minutes(1),
      expires_at: minutes(-60 * 24 * 29),
    },
    {
      id: uuid(),
      created_at: minutes(60 * 24 * 4),
      last_used_at: minutes(60 * 26),
      expires_at: minutes(-60 * 24 * 25),
    },
  ];
  let preference: NotificationPreference = {
    push_enabled: true,
    email_enabled: true,
    group_overrides: {},
    version: 1,
  };
  let notifications = seedNotifications();

  const check = (version: number) => {
    if (version !== profile.version) throw new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
  };

  return {
    browserPush: options.push ?? createMockPushAdapter(),
    async registerDevice(token) {
      if (token.length < 16 || token.length > 4096 || !/^[\x21-\x7e]+$/.test(token))
        throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      const known = [...devices.values()].find((entry) => entry.token === token);
      const device: Device = {
        id: known?.device.id ?? uuid(),
        platform: 'WEB',
        active: true,
        last_seen_at: new Date().toISOString(),
      };
      devices.set(device.id, { token, device });
      return { ...device };
    },
    async removeDevice(deviceId) {
      // Like the server: removing a device that is already gone still succeeds.
      devices.delete(deviceId);
    },
    async updateProfile(current, change) {
      check(current.version);
      profile = {
        ...profile,
        // Verification lives with the auth mock; keep whatever the session shows.
        email_verified_at: current.email_verified_at,
        ...(change.fullName !== undefined ? { full_name: change.fullName.trim() } : {}),
        version: profile.version + 1,
      };
      return profile;
    },
    async setAvatar(current, file) {
      check(current.version);
      avatar = file;
      profile = {
        ...profile,
        email_verified_at: current.email_verified_at,
        avatar: file ? '/api/v1/me/avatar' : null,
        version: profile.version + 1,
      };
      return profile;
    },
    async avatar() {
      return avatar;
    },
    async changePassword(current, next) {
      if (current !== password) throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
      if (next.length < 8) throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      password = next;
      sessions = [];
    },
    async sessions() {
      return structuredClone(sessions);
    },
    async revokeSession(id) {
      if (!sessions.some((item) => item.id === id))
        throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      sessions = sessions.filter((item) => item.id !== id);
    },
    async preferences() {
      return structuredClone(preference);
    },
    async savePreferences(next) {
      if (next.version !== preference.version)
        throw new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
      preference = { ...structuredClone(next), version: preference.version + 1 };
      return structuredClone(preference);
    },
    async notifications({ unread, cursor, limit = 20 }) {
      const filtered = notifications.filter((item) =>
        unread === undefined ? true : unread ? !item.read_at : Boolean(item.read_at),
      );
      const start = cursor ? Number(cursor) : 0;
      const items = filtered.slice(start, start + limit);
      return {
        items: structuredClone(items),
        unreadCount: notifications.filter((item) => !item.read_at).length,
        nextCursor: start + limit < filtered.length ? String(start + limit) : null,
      };
    },
    async markAllRead(newestId) {
      const start = notifications.findIndex((item) => item.id === newestId);
      if (start < 0) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      const now = new Date().toISOString();
      notifications = notifications.map((item, index) =>
        index < start || item.read_at ? item : { ...item, read_at: now },
      );
    },
    async markRead(id) {
      const found = notifications.find((item) => item.id === id);
      if (!found) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      const updated = { ...found, read_at: found.read_at ?? new Date().toISOString() };
      notifications = notifications.map((item) => (item.id === id ? updated : item));
      return updated;
    },
  };
}
