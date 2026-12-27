import type { ReactNode } from 'react';
import type { Trip } from '@/features/trips/trips-repository';
import type { PlanConflicts } from '../conflict-model';
import type { Plan, RouteMode } from '../plan-repository';
import type { Preview } from './api';

export interface Comparison {
  preview: Preview;
  itemIds: string[];
  side: 'current' | 'proposed';
  date: string;
}
export interface PanelProps {
  tripId: string;
  plan: Plan;
  trip: Trip;
  dates: string[];
  initialDate: string;
  mode: RouteMode | undefined;
  onClose: () => void;
}
export type ApplyResult = 'applied' | 'unchanged' | 'cancelled' | 'refresh';
export interface OptimizeProps extends PanelProps {
  onCompare: (value: Comparison | null) => void;
  onApply: (preview: Preview, itemIds: string[]) => Promise<ApplyResult>;
  busy: boolean;
  routeSummary?: ReactNode;
}
export interface ValidationProps extends PanelProps {
  conflicts: PlanConflicts['items'];
  onActivity: (id: string, edit: boolean, mode?: RouteMode) => void;
  onOptimize?: (date: string, mode?: RouteMode) => void;
}

/** The two DSS panels that open in place of the itinerary. */
export type Tool = 'optimize' | 'validate';
