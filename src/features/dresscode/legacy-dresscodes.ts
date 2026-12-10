import type { Scope } from './dresscode-types';

export interface LegacyDresscode {
  id: string;
  title: string;
  description: string | null;
  public_description: string | null;
  scope_type: Scope['scope_type'];
  target_id: string | null;
  plan_date: string | null;
  session: Scope['session'] | null;
  reference_image_available: boolean;
  source: string | null;
  read_only: true;
  review_required: boolean;
}

const scopes: readonly string[] = ['TRIP', 'DAY', 'SESSION', 'ACTIVITY'];
const sessions: readonly string[] = ['MORNING', 'AFTERNOON', 'EVENING'];
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const rawText = (value: unknown) => (typeof value === 'string' ? value : null);

/**
 * Legacy content has no proven typed rules or confirmation provenance. Keep its text intact
 * and expose current records as read-only alongside typed proposals.
 * The backend marks superseded decision mirrors with reserves_scope=false.
 */
export function normalizeLegacyDresscodes(values: readonly unknown[]): LegacyDresscode[] {
  const seen = new Set<string>();
  const result: LegacyDresscode[] = [];
  for (const value of values) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const id = text(item.id);
    const title = text(item.label) ?? text(item.title);
    if (
      !id ||
      !title ||
      typeof item.scope_type !== 'string' ||
      !scopes.includes(item.scope_type) ||
      item.active === false ||
      item.reserves_scope === false ||
      seen.has(id)
    )
      continue;
    seen.add(id);
    const scope_type = item.scope_type as Scope['scope_type'];
    const session =
      scope_type === 'SESSION' &&
      typeof item.session === 'string' &&
      sessions.includes(item.session)
        ? (item.session as NonNullable<Scope['session']>)
        : null;
    result.push({
      id,
      title,
      description: rawText(item.description),
      public_description: rawText(item.public_description),
      scope_type,
      target_id:
        scope_type === 'ACTIVITY' ? (text(item.activity_id) ?? text(item.target_id)) : null,
      plan_date:
        typeof item.plan_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.plan_date)
          ? item.plan_date
          : null,
      session,
      reference_image_available: item.reference_image_available === true,
      source: text(item.source),
      read_only: true,
      review_required: item.review_required !== false,
    });
  }
  return result;
}
