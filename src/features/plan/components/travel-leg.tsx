import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatDistance, formatDuration } from '../format';
import type { Stop } from '../itinerary-model';
import { ROUTE_MODES, type RouteMode, type RouteResult } from '../plan-repository';
import { useRouteLegs } from '../queries';
import styles from './day-view.module.css';
import { ModeIcon } from './route-mode';

export interface LegResult {
  data: RouteResult | null | undefined;
  isLoading: boolean;
  isError: boolean;
}

function useTravelText() {
  const { t } = useTranslation();
  return (result: LegResult | undefined) => {
    const leg = result?.data?.leg;
    if (leg)
      return `${formatDuration(leg.duration_seconds, t)} · ${formatDistance(leg.distance_m)}`;
    return result?.isLoading ? t('dayView.leg.finding') : t('dayView.leg.missing');
  };
}

/** One way of travelling with its own time, asked for only once the menu is open. */
function ModeChoice({ mode, from, to }: { mode: RouteMode; from: Stop; to: Stop }) {
  const { t } = useTranslation();
  const [result] = useRouteLegs([from, to], mode);
  const text = useTravelText();
  return (
    <DropdownMenuRadioItem value={mode} className="min-h-12 px-4 py-1.5">
      <ModeIcon mode={mode} className="size-5" />
      <span className="grid min-w-0 flex-1 text-left">
        <span className="text-[15px] font-semibold text-ink">
          {t(`planTools.route.modes.${mode}`)}
        </span>
        <span className="text-[13px] font-normal text-muted-foreground">{text(result)}</span>
        {result?.data?.leg && result.data.carEstimate && (
          <span className="text-[13px] font-normal text-muted-foreground">
            {t('dayView.leg.estimate')}
          </span>
        )}
      </span>
    </DropdownMenuRadioItem>
  );
}

/** How long it takes to get to the next place. Tap to change how the group travels. */
export function TravelLeg({
  from,
  to,
  mode,
  result,
  late,
  busy,
  onMode,
}: {
  from: Stop;
  to: Stop;
  mode: RouteMode;
  result: LegResult | undefined;
  /** The gap before the next activity is shorter than the journey. */
  late: boolean;
  /** Something is being dragged: a journey not looked up yet stays blank. */
  busy: boolean;
  onMode: (mode: RouteMode) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const words = useTravelText();
  const text = busy && !result?.data ? '' : words(result);
  return (
    <div className={styles.leg} data-late={late ? '' : undefined}>
      <span className={styles.legIcon}>
        <ModeIcon mode={mode} className="size-5" />
      </span>
      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger
          className={styles.legButton}
          aria-label={t('dayView.leg.label', { place: to.location.name, travel: text })}
        >
          {text}
          <ChevronDown className="size-4" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={4} className="w-72 rounded-2xl p-2">
          <DropdownMenuLabel className="px-4 text-[13px]">
            {t('dayView.leg.group')}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={mode}
            onValueChange={(next) => {
              const chosen = ROUTE_MODES.find((item) => item === next);
              if (chosen) onMode(chosen);
            }}
          >
            {ROUTE_MODES.map((item) => (
              <ModeChoice key={item} mode={item} from={from} to={to} />
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
