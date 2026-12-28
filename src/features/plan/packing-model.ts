import { foldText } from '@/features/trips/dashboard-model';
import type { PackingItem } from './plan-repository';
import { localDate } from './itinerary-model';

/** The previous calendar day, even if the trip starts shortly after midnight or DST changes. */
export function eveningBefore(start: string, zone: string) {
  const day = new Date(Date.parse(localDate(start, zone)) - 86_400_000).toISOString().slice(0, 10);
  return day + 'T20:00';
}

/** Dot colours for lists, picked from the list name so a list keeps its colour. */
const COLORS = [
  { dot: 'bg-info', bar: 'bg-info' },
  { dot: 'bg-accent', bar: 'bg-accent' },
  { dot: 'bg-success', bar: 'bg-success' },
  { dot: 'bg-sun', bar: 'bg-sun' },
  { dot: 'bg-danger', bar: 'bg-danger' },
  { dot: 'bg-primary', bar: 'bg-primary' },
] as const;

export function listColor(name: string) {
  const hash = [...name].reduce((total, char) => (total * 31 + char.charCodeAt(0)) >>> 0, 7);
  return COLORS[hash % COLORS.length] ?? COLORS[0];
}

export const isPacked = (item: PackingItem) => item.status === 'COMPLETED';

export interface PackingList {
  /** null for items without a category. */
  name: string | null;
  items: PackingItem[];
  packed: number;
}

export type PackingRow = [PackingItem, ...PackingItem[]];

/** The API returns one item per carrier, without a shared assignment ID. Keep
 * identical copies together for display only, even as people tick them off. */
export function packingRows(items: PackingItem[]): PackingRow[] {
  const rows: PackingRow[] = [];
  const groups = new Map<string, PackingRow[]>();
  for (const item of items) {
    if (!item.assigned_member_id) {
      rows.push([item]);
      continue;
    }
    const key = JSON.stringify([
      item.category,
      item.name,
      quantityLabel(item.quantity),
      item.unit,
      item.note,
      item.due_at,
    ]);
    const matches = groups.get(key) ?? [];
    const row = matches.find((entries) =>
      entries.every((entry) => entry.assigned_member_id !== item.assigned_member_id),
    );
    if (row) row.push(item);
    else {
      const next: PackingRow = [item];
      rows.push(next);
      matches.push(next);
      groups.set(key, matches);
    }
  }
  return rows;
}

/** Items grouped by category in first-seen order; `extra` adds empty lists the user just made. */
export function groupPacking(items: PackingItem[], extra: string[] = []): PackingList[] {
  const lists = new Map<string | null, PackingItem[]>();
  for (const item of items) {
    const key = item.category?.trim() || null;
    lists.set(key, [...(lists.get(key) ?? []), item]);
  }
  for (const name of extra) if (!lists.has(name)) lists.set(name, []);
  return [...lists].map(([name, list]) => ({
    name,
    items: list,
    packed: list.filter(isPacked).length,
  }));
}

/** "3x Áo thun", "Áo thun x3" or "Áo thun ×3" → quantity 3; anything else is one. */
export function parseItem(text: string) {
  const trimmed = text.trim();
  const leading = /^(\d{1,4})\s*[x×*]\s+(.+)$/i.exec(trimmed);
  if (leading?.[1] && leading[2]) return { name: leading[2].trim(), quantity: leading[1] };
  const trailing = /^(.+?)\s+[x×*]\s*(\d{1,4})$/i.exec(trimmed);
  if (trailing?.[1] && trailing[2]) return { name: trailing[1].trim(), quantity: trailing[2] };
  return { name: trimmed, quantity: '1' };
}

/** Shows "2" for "2.00" and keeps real decimals ("1.5"). */
export const quantityLabel = (quantity: string) => String(Number(quantity));

const ICONS: [keywords: string[], icon: string][] = [
  [['quan ao', 'clothes', 'clothing', 'ao', 'trang phuc'], '👕'],
  [['ve sinh', 'toilet', 'my pham', 'skincare'], '🧴'],
  [['giay to', 'document', 'tien', 'money', 'passport', 'ho chieu'], '🪪'],
  [['dien tu', 'electronic', 'sac', 'charger', 'cong nghe'], '🔌'],
  [['bien', 'beach', 'boi', 'swim'], '🏖️'],
  [['leo nui', 'hiking', 'trekking', 'di bo', 'camping', 'cam trai'], '🥾'],
  [['thuoc', 'y te', 'medicine', 'first aid', 'so cuu'], '💊'],
  [['an', 'food', 'snack', 'do an'], '🍙'],
  [['tre em', 'kid', 'baby', 'em be'], '🧸'],
];

/** An emoji for a list, guessed from its name; a backpack when nothing matches. */
export function listIcon(name: string) {
  // Whole words only, so a short keyword never matches inside another word.
  const folded = ` ${foldText(name).replace(/[^a-z0-9]+/g, ' ')} `;
  return (
    ICONS.find(([keywords]) => keywords.some((word) => folded.includes(` ${word} `)))?.[1] ?? '🎒'
  );
}

/** Items whose name contains every typed word, ignoring case and Vietnamese accents. */
export function matchesSearch(item: PackingItem, query: string) {
  const terms = foldText(query).split(/\s+/).filter(Boolean);
  const text = foldText(`${item.name} ${item.category ?? ''}`);
  return terms.every((term) => text.includes(term));
}

export type TemplateId =
  'clothes' | 'toiletries' | 'documents' | 'electronics' | 'beach' | 'hiking';
export const TEMPLATES: { id: TemplateId; icon: string }[] = [
  { id: 'clothes', icon: '👕' },
  { id: 'toiletries', icon: '🧴' },
  { id: 'documents', icon: '🪪' },
  { id: 'electronics', icon: '🔌' },
  { id: 'beach', icon: '🏖️' },
  { id: 'hiking', icon: '🥾' },
];
