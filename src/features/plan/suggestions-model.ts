/**
 * Packing and dress code suggestions from the server (FR-DS01/DS03, `recommendations.openapi.json`):
 * rule-based, each with its reasons. A preview never changes the Plan and expires after 30 minutes;
 * applying writes only the chosen items (source DSS) and raises plan_version once. The published
 * schema leaves the item payloads open, so they are read defensively here.
 */
export type SuggestionKind = 'PACKING' | 'DRESS_CODE';
export type SuggestionStatus = 'PREVIEWED' | 'APPLIED' | 'REJECTED' | 'EXPIRED';

export interface SuggestionItem {
  /** 24 hex characters, the id `apply` takes. */
  id: string;
  kind: SuggestionKind;
  /** Packing item name or dress code label. */
  title: string;
  description: string | null;
  condition?: string | null;
  quantity: string | null;
  unit: string | null;
  category: string | null;
  activityId: string | null;
  date: string | null;
  reasons: string[];
  /** ALREADY_IN_PLAN, MANUAL_DRESS_CODE, ACTIVITY_REMOVED. */
  warnings: string[];
}

export interface SuggestionSource {
  provider: string;
  stale: boolean;
  isMock: boolean;
  credits: { text: string; url: string }[];
}

export interface Suggestions {
  id: string;
  status: SuggestionStatus;
  basePlanVersion: number;
  expiresAt: string | null;
  canApply: boolean;
  items: SuggestionItem[];
  /** WEATHER_UNAVAILABLE, FORECAST_OUT_OF_RANGE, … */
  warnings: string[];
  sources: SuggestionSource[];
  applied: { created: number; skipped: number } | null;
}

/** Items that cannot be added: already in the Plan, or their activity is gone. */
const BLOCKING = ['ALREADY_IN_PLAN', 'ACTIVITY_REMOVED'];
export const canAdd = (item: SuggestionItem) =>
  !item.warnings.some((warning) => BLOCKING.includes(warning));

type Json = Record<string, unknown>;
const record = (value: unknown): Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const texts = (value: unknown) => list(value).flatMap((item) => text(item) ?? []);
const STATUSES: SuggestionStatus[] = ['PREVIEWED', 'APPLIED', 'REJECTED', 'EXPIRED'];

function item(value: unknown): SuggestionItem | null {
  const raw = record(value);
  const id = text(raw.id);
  const kind = raw.kind === 'PACKING' || raw.kind === 'DRESS_CODE' ? raw.kind : null;
  if (!id || !kind) return null;
  const fields = record(kind === 'PACKING' ? raw.packing_item : raw.dress_code);
  const title = text(kind === 'PACKING' ? fields.name : fields.label);
  if (!title) return null;
  // The schema documents one `reason`; earlier servers sent a `reasons` list. Accept both.
  const reasons = Array.isArray(raw.reasons) ? texts(raw.reasons) : [text(raw.reason) ?? []].flat();
  return {
    id,
    kind,
    title,
    description: text(fields.description),
    condition: text(raw.condition),
    quantity: kind === 'PACKING' ? (text(fields.quantity) ?? '1') : null,
    unit: text(fields.unit),
    category: text(fields.category),
    activityId: text(fields.activity_id),
    date: text(raw.date) ?? text(fields.plan_date),
    reasons,
    warnings: texts(raw.warnings),
  };
}

function source(value: unknown): SuggestionSource {
  const raw = record(value);
  return {
    provider: text(raw.provider) ?? '',
    stale: raw.stale === true,
    isMock: raw.is_mock === true,
    credits: list(raw.attribution).flatMap((entry) => {
      const credit = record(entry);
      const label = text(credit.text);
      const url = text(credit.url);
      return label && url?.startsWith('https://') ? [{ text: label, url }] : [];
    }),
  };
}

export function readSuggestions(value: unknown): Suggestions {
  const raw = record(value);
  const applied = raw.applied === null || raw.applied === undefined ? null : record(raw.applied);
  const status = STATUSES.find((candidate) => candidate === raw.status) ?? 'EXPIRED';
  return {
    id: text(raw.id) ?? '',
    status,
    basePlanVersion: typeof raw.base_plan_version === 'number' ? raw.base_plan_version : 0,
    expiresAt: text(raw.expires_at),
    canApply: raw.can_apply === true,
    items: list(raw.items).flatMap((entry) => item(entry) ?? []),
    warnings: texts(raw.warnings),
    sources: list(raw.sources).map(source),
    applied: applied
      ? { created: list(applied.created).length, skipped: list(applied.skipped).length }
      : null,
  };
}
