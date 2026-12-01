import {
  Bell,
  CalendarClock,
  HandCoins,
  Lock,
  MailPlus,
  Plane,
  Users,
  Backpack,
  type LucideIcon,
} from 'lucide-react';
import type { AppNotification } from './account-repository';

interface Kind {
  icon: LucideIcon;
  tone: string;
  /** Workspace section the notification is about, if it belongs to a trip. */
  section: string | null;
}

/** Types are open-ended strings from the server, so match on their prefix. */
const KINDS: [prefix: RegExp, kind: Kind][] = [
  [
    /^(CONTRIBUTION|EXPENSE|FUND|REFUND)/,
    { icon: HandCoins, tone: 'bg-success-soft text-success', section: 'budget' },
  ],
  [/^CLOSURE/, { icon: Lock, tone: 'bg-warning-soft text-warning', section: 'budget' }],
  [
    /^(TRIP_INVITATION|INVITATION)/,
    { icon: MailPlus, tone: 'bg-info-soft text-info', section: 'crew' },
  ],
  [/^MEMBER/, { icon: Users, tone: 'bg-info-soft text-info', section: 'crew' }],
  [
    /^(ACTIVITY|PLAN|REMINDER)/,
    { icon: CalendarClock, tone: 'bg-primary-soft text-primary', section: 'itinerary' },
  ],
  [
    /^PACKING/,
    { icon: Backpack, tone: 'bg-accent-soft text-accent-soft-foreground', section: 'packing' },
  ],
  [/^PRICE/, { icon: Plane, tone: 'bg-sun-soft text-sun-soft-foreground', section: 'itinerary' }],
];
const FALLBACK: Kind = {
  icon: Bell,
  tone: 'bg-surface-muted text-muted-foreground',
  section: null,
};

export function notificationKind(type: string): Kind {
  return KINDS.find(([prefix]) => prefix.test(type))?.[1] ?? FALLBACK;
}

/** Where tapping a notification goes: the trip section it is about, or nowhere. */
export function notificationLink(notification: AppNotification) {
  if (!notification.trip_id) return null;
  const { section } = notificationKind(notification.type);
  return `/app/trips/${notification.trip_id}${section ? `/${section}` : ''}`;
}

/** Calendar day (local) a notification belongs to, for grouping in the full list. */
export const notificationDay = (notification: AppNotification) =>
  new Date(notification.created_at).toDateString();

const LOCALES: Record<string, string> = { vi: 'vi-VN', en: 'en-GB' };

/** "5 phút trước" / "5 minutes ago" for the last day, then a short date. */
export function relativeTime(iso: string, language: string, now = Date.now()) {
  const locale = LOCALES[language] ?? 'vi-VN';
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (Math.abs(seconds) < 60) return format.format(0, 'second');
  if (Math.abs(seconds) < 3600) return format.format(Math.round(seconds / 60), 'minute');
  if (Math.abs(seconds) < 86_400) return format.format(Math.round(seconds / 3600), 'hour');
  if (Math.abs(seconds) < 7 * 86_400) return format.format(Math.round(seconds / 86_400), 'day');
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(iso));
}
