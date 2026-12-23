import type { components } from '@/lib/api/generated/dresscode';

export const ATTRIBUTES = ['COLOR', 'GARMENT'] as const;
export type Attribute = components['schemas']['TypedDresscodeQuestion']['attribute'];
export type ColorRule = components['schemas']['TypedDresscodeColor'];
export type GarmentRule = components['schemas']['TypedDresscodeGarment'];
export type Rule = ColorRule | GarmentRule;
export interface Scope {
  scope_type: 'TRIP' | 'DAY' | 'SESSION' | 'ACTIVITY';
  target_id?: string | null;
  plan_date?: string | null;
  session?: 'MORNING' | 'AFTERNOON' | 'EVENING' | null;
  selection_mode: 'ALL' | 'SELECTED';
  activity_ids: string[];
}
export interface Option {
  id: string;
  combination_id?: string | null;
  label: string;
  value: Rule;
  media_ids?: string[];
  description?: string | null;
  outfit_id?: string | null;
  reference_image?: OutfitReferenceImage | null;
}
export interface Question {
  attribute: Attribute;
  options: Option[];
}
export interface CombinedOption {
  id: string;
  color: Option;
  garment: Option;
}
export interface DraftOptionInput {
  id?: string;
  combination_id?: string | null;
  label: string;
  value: Rule;
  media_ids?: string[];
  description?: string | null;
  outfit_id?: string | null;
}
export interface Tally {
  counts: Record<string, number>;
  total_votes: number;
  winning_option_ids: string[];
  tied?: boolean;
}
export interface ReadyResult extends Tally {
  option_id?: string;
  poll_id?: string;
  cutoff_at?: string;
}
export interface Round {
  id: string;
  status: 'OPEN' | 'CLOSED' | 'CANCELLED';
  attributes: Attribute[];
  closes_at: string;
  eligible_voter_count: number;
  completed_member_count: number;
  eligible?: boolean;
  my_answers: Partial<Record<Attribute, string>>;
  tally: Partial<Record<Attribute, Tally>>;
  questions?: Question[];
}
export type ReplacementVote = components['schemas']['TypedDresscodeReplacementVote'];
export interface Proposal extends Scope {
  id: string;
  title: string;
  instruction?: string | null;
  scope_key: string;
  required_attributes: Attribute[];
  version: number;
  status: 'DRAFT' | 'VOTING' | 'CLOSED' | 'CONFIRMED' | 'CANCELLED';
  questions: Question[];
  rounds: Round[];
  ready_results: Partial<Record<Attribute, ReadyResult>>;
  base_decision_id?: string | null;
  can_confirm?: boolean;
  cannot_confirm_reason?: string | null;
  requires_revote_attributes?: components['schemas']['TypedDresscodeProposal']['requires_revote_attributes'];
  content_locked?: boolean;
  replacement_vote?: ReplacementVote;
}
export interface Decision {
  id: string;
  proposal_id: string;
  scope_key: string;
  scope_version: number;
  active: boolean;
  values: Partial<Record<Attribute, Rule>>;
  origins: components['schemas']['TypedDresscodeDecisionRecord']['origins'];
}
export type Activity = components['schemas']['TypedDresscodeActivity'];
export interface EffectiveAttribute {
  mode?: string;
  rule?: Rule | null;
  source?: unknown;
}
export interface Workflow {
  schema_version: 2;
  trip_id: string;
  plan_version: number;
  export_revision: number;
  permissions: { can_edit: boolean; can_confirm: boolean; can_vote: boolean };
  activities: Activity[];
  proposals: Proposal[];
  decisions: Decision[];
  effective_by_activity: Record<
    string,
    { color?: EffectiveAttribute; garment?: EffectiveAttribute }
  >;
  legacy: unknown[];
}
export interface DraftInput extends Scope {
  title: string;
  instruction: string | null;
  required_attributes: Attribute[];
  questions: {
    attribute: Attribute;
    options: DraftOptionInput[];
  }[];
  base_decision_id?: string | null;
}
export type Command =
  | { kind: 'save'; proposalId?: string; input: DraftInput; expected_version?: number }
  | { kind: 'open'; proposal_id: string; attributes: Attribute[]; closes_at: string }
  | { kind: 'vote'; poll_id: string; answers: { attribute: Attribute; option_id: string }[] }
  | {
      kind: 'decide';
      proposal_id: string;
      selections: Partial<Record<Attribute, string>>;
      direct: boolean;
      expected_scope_version: number;
    }
  | { kind: 'cancel'; proposal_id: string }
  | { kind: 'delete'; proposal_id: string }
  | {
      kind: 'add-option';
      proposal_id: string;
      attribute: Attribute;
      label: string;
      value: Rule;
      media_ids: string[];
      description?: string | null;
      outfit_id?: string | null;
    }
  | {
      kind: 'add-combination';
      proposal_id: string;
      color: DraftOptionInput;
      garment: DraftOptionInput;
    }
  | { kind: 'media-hide'; media_id: string; reason: string }
  | { kind: 'media-report'; media_id: string; reason: string }
  | { kind: 'set-session'; activity_id: string; session: Activity['manual_session'] };
export interface MediaAsset {
  image_id: string;
  media_id: string;
  mime_type: string;
  size_bytes: number;
}
export interface OutfitReferenceImage {
  url: string | null;
  source_url: string;
  attribution: string;
  usage_status: 'REFERENCE_ONLY' | 'LINK_ONLY';
  review_status?: string;
  license_url?: string | null;
  review_notes?: string | null;
}
export interface OutfitColor {
  name_vi: string;
  hex: string;
}
export interface OutfitSuggestion {
  id: string;
  name: string;
  recognition?: string;
  outfit_examples?: string[];
  catalog_only?: boolean;
  accepted_variants?: string[];
  media_ids?: string[];
  reference_image?: OutfitReferenceImage | null;
  matched_activity_ids?: string[];
  missing_context_activity_ids?: string[];
  reason?: string;
  recommended_colors?: OutfitColor[];
  kind?: 'normal' | 'special';
  score?: number | null;
  coverage?: number | null;
  review_required?: boolean;
  provisional?: boolean;
  suggested_wear_duration_minutes?: number | null;
  not_recommended_activity_ids?: string[];
  warnings?: string[];
}
export interface OutfitVisitContext {
  activity_id: string;
  plan_date?: string;
  place_type_tags?: string[];
  planned_duration_hours?: number;
  visit_time_band?: 'morning' | 'afternoon' | 'evening';
}
export interface MissingOutfitContext {
  activity_id: string;
  fields: string[];
}
export interface OutfitLibrary {
  schema_version?: 2;
  plan_version?: number;
  scope?: Scope;
  outfits: OutfitSuggestion[];
  /** Highest context scores, independent of the legacy editor's display priorities. */
  top_scored_outfits?: OutfitSuggestion[];
  catalog?: OutfitSuggestion[];
  assets: unknown[];
  reason?: string;
  discovery_outfits?: OutfitSuggestion[];
  missing_context?: MissingOutfitContext[];
  model_version?: string;
  catalog_version?: string;
  place_type_labels_vi?: Record<string, string>;
}
export interface ColorSuggestion {
  id: string;
  name_vi: string;
  hex: string;
  context_label: string;
  source: 'DSS' | 'MOCK';
}
export interface ColorRecommendations {
  colors: ColorSuggestion[];
  reason?: string;
}
export interface MutationResult {
  plan_version: number;
  id?: string;
  proposal_id?: string;
  combination_id?: string;
  [key: string]: unknown;
}
export interface DresscodeRepository {
  get(tripId: string, signal?: AbortSignal): Promise<Workflow>;
  preview(
    tripId: string,
    input: DraftInput,
    expectedPlanVersion: number,
    signal?: AbortSignal,
  ): Promise<{
    affected_activity_ids: string[];
    requires_revote_attributes: Attribute[];
    warnings: unknown[];
    plan_version: number;
  }>;
  uploadMedia?(tripId: string, file: File): Promise<MediaAsset>;
  media?(tripId: string, mediaId: string, signal?: AbortSignal): Promise<Blob>;
  library?(
    tripId: string,
    scope: Scope,
    signal?: AbortSignal,
    expectedPlanVersion?: number,
    contexts?: readonly OutfitVisitContext[],
  ): Promise<OutfitLibrary>;
  /** Read-only single-colour choices for the current scope; never confirms or creates a draft. */
  recommendations?(
    tripId: string,
    scope: Scope,
    signal?: AbortSignal,
  ): Promise<ColorRecommendations>;
  notices?(tripId: string, scope: Scope, signal?: AbortSignal): Promise<unknown>;
  execute(
    tripId: string,
    version: number,
    command: Command,
    requestId: string,
  ): Promise<MutationResult>;
}
