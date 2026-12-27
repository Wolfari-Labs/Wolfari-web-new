import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RouteCredits } from '../components/route-mode';
import { formatDistance, formatDuration, formatPlanDay } from '../format';
import type { Stop } from '../itinerary-model';
import { mapRouteStatus } from '../map-model';
import type { Plan } from '../plan-repository';
import { useRouteLegs } from '../queries';
import { comparisonJourneys, usableRoad } from './comparison-model';
import type { Comparison } from './types';

type Legs = ReturnType<typeof useRouteLegs>;
interface Input {
  comparison: Comparison | null;
  plan: Plan | undefined;
  stops: Stop[];
  timeZone: string;
  enabled: boolean;
}

const BATCH = 6;

function totals(legs: Legs) {
  if (!legs.length) return null;
  let meters = 0,
    seconds = 0;
  for (const result of legs) {
    const leg = result.data?.leg;
    if (!leg || result.isError || result.data?.stale || result.data?.isMock || !usableRoad(leg))
      return null;
    meters += leg.distance_m;
    seconds += leg.duration_seconds;
  }
  return { meters, seconds };
}

/** One map displays the active side. The invisible side shares its directed-pair subscriptions.
 * A null separator prevents a request between the end of one route and the start of the other. */
export function useComparison({ comparison, plan, stops, timeZone, enabled }: Input) {
  const { t, i18n } = useTranslation();
  const en = i18n.language === 'en';
  const pair = useMemo(
    () => (comparison && plan ? comparisonJourneys(comparison, plan, stops, timeZone) : null),
    [comparison, plan, stops, timeZone],
  );
  const proposed = comparison?.side === 'proposed';
  const visible = proposed ? pair?.proposed : pair?.current;
  const other = proposed ? pair?.current : pair?.proposed;
  const points = enabled && visible && other ? [...visible.visits, null, ...other.visits] : [];
  // Avoid issuing hundreds of route requests at once for a long itinerary. Recompute the
  // window synchronously when switching recommendation, day, side or selected groups.
  const key = JSON.stringify([
    comparison?.preview.recommendation_id,
    comparison?.date,
    comparison?.side,
    comparison?.itemIds,
    enabled,
  ]);
  const [windowSize, setWindowSize] = useState({ key: '', limit: 0 });
  const limit = windowSize.key === key ? windowSize.limit : BATCH + 1;
  const results = useRouteLegs(points.slice(0, limit), comparison?.preview.scope.travel_mode);
  const more = points.length > limit;
  const loading = results.some((r) => r.isFetching);
  const blocked = results.some((r) => ['limited', 'unavailable'].includes(mapRouteStatus(r)));
  useEffect(() => {
    if (!more || loading || blocked) return;
    const timer = window.setTimeout(() => setWindowSize({ key, limit: limit + BATCH }), 60);
    return () => window.clearTimeout(timer);
  }, [more, loading, blocked, key, limit]);

  if (!pair || !visible || !other || !comparison) return null;
  const active = results.slice(0, Math.max(0, visible.visits.length - 1));
  const inactive = results.slice(visible.visits.length + 1);
  const current = totals(proposed ? inactive : active);
  const next = totals(proposed ? active : inactive);
  const simulated =
    results.some((r) => r.data?.isMock) ||
    comparison.preview.provider_evidence.some((e) => e.is_mock);
  const evidenceUncertain = comparison.preview.provider_evidence.some((e) => e.stale);
  const duration = (seconds: number) =>
    seconds < 60 ? Math.round(seconds) + (en ? ' sec' : ' giây') : formatDuration(seconds, t);
  const total = (value: NonNullable<typeof current>) =>
    formatDistance(value.meters, i18n.language) + ' · ' + duration(value.seconds);
  const pending = loading || (more && !blocked);
  let detail: string;
  if (!enabled)
    detail = en
      ? 'Show the route on the map to compare travel estimates.'
      : 'Bật đường đi trên bản đồ để so sánh quãng đường và thời gian.';
  else if (pending)
    detail = en ? 'Checking routes for both options…' : 'Đang tìm đường cho cả hai phương án…';
  else if (simulated)
    detail = en
      ? 'Some routing data is simulated. Travel estimates are unverified.'
      : 'Chưa xác minh được thời gian di chuyển vì có dữ liệu mô phỏng.';
  else if (blocked || evidenceUncertain || !current || !next)
    detail = en
      ? 'Some legs are unverified. A full comparison is unavailable.'
      : 'Chưa xác minh được đủ các chặng để so sánh hai tuyến.';
  else {
    detail =
      (en ? 'Current ' : 'Hiện tại ') +
      total(current) +
      (en ? ' → Proposed ' : ' → Đề xuất ') +
      total(next) +
      '.';
    if (pair.sameVisits) {
      const delta = Math.round(current.seconds - next.seconds);
      if (delta !== 0)
        detail +=
          ' ' +
          (delta > 0
            ? en
              ? 'Estimated time saved '
              : 'Ước tính tiết kiệm '
            : en
              ? 'Additional travel time '
              : 'Thời gian đi tăng ') +
          duration(Math.abs(delta)) +
          '.';
    }
  }
  const changes = !pair.sameVisits
    ? en
      ? 'The visits differ between these routes.'
      : 'Hai tuyến có các lượt ghé khác nhau.'
    : pair.orderChanged
      ? en
        ? 'The visit order changes.'
        : 'Thứ tự ghé thay đổi.'
      : en
        ? 'Visit order is unchanged.'
        : 'Thứ tự ghé giữ nguyên.';
  const summary = (
    <div className="grid gap-1 rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm text-ink">
      <p className="font-semibold">
        {proposed
          ? en
            ? 'Proposed route'
            : 'Tuyến đề xuất'
          : en
            ? 'Current route'
            : 'Tuyến hiện tại'}{' '}
        · {formatPlanDay(comparison.date, i18n.language)} · {visible.rows.length}
        {en ? (visible.rows.length === 1 ? ' visit' : ' visits') : ' lượt ghé'}
      </p>
      {visible.anchors.length > 0 && (
        <p className="text-xs text-muted-foreground">{visible.anchors.join(' → ')}</p>
      )}
      <p>
        {changes}
        {pair.timeChanges > 0 && (en ? ' Visit times also change.' : ' Giờ hoạt động có thay đổi.')}
      </p>
      <p role="status" className="text-xs leading-relaxed text-muted-foreground">
        {detail}
      </p>
      <RouteCredits results={results.map((r) => r.data)} estimate />
    </div>
  );
  return {
    stops: visible.markers,
    legs: active.filter((r) => !r.data?.isMock && (!r.data?.leg || usableRoad(r.data.leg))),
    summary,
  };
}
