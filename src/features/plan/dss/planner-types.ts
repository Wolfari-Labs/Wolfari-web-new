import type { components as Places } from '@/lib/api/generated/places';
import type { components as Travel } from '@/lib/api/generated/travel-dss';

type Schema = Travel['schemas'];

/** How full a day may get, from relaxed to packed. */
export const PACES = ['RELAXED', 'BALANCED', 'PACKED'] as const;
export type Pace = (typeof PACES)[number];

/** Every choice is sent, so what is on screen is what the server plans with. */
export type PlanRequest = Omit<Schema['AutoRequest'], 'auto'> & {
  auto: Required<Schema['AutoPlan']>;
};
export type PlanSummary = Schema['PlanSummary'];
export type VisitExplanation = Schema['VisitExplanation'];
export type VisitReason = VisitExplanation['reasons'][number];
export type PlannedBreak = Schema['PlannedBreak'];
export type ProposedDay = Schema['DayResult'];
/** A route-order preview that was asked for with `auto`: those always carry a summary. */
export type Proposal = Schema['Preview'] & { summary: PlanSummary };

/** A must-see of a province, ready to be saved like any search result. */
export type Highlight = Places['schemas']['PlaceHighlight'];
