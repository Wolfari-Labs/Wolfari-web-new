import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDresscodeCopy } from './dresscode-copy';
import type { DresscodeRepository, Scope } from './dresscode-types';

type ColorChoice = { name_vi: string; hex: string };
export function ColorSuggestions({
  repository,
  tripId,
  scope,
  onPick,
  selectedHexes = [],
}: {
  repository: DresscodeRepository;
  tripId: string;
  scope: Scope;
  onPick: (color: ColorChoice) => void;
  selectedHexes?: readonly string[];
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const heading = useId();
  const panel = useId();
  const [shown, setShown] = useState(false);
  const scopeReady =
    (scope.scope_type === 'ACTIVITY' ||
      scope.selection_mode !== 'SELECTED' ||
      scope.activity_ids.length > 0) &&
    (scope.scope_type !== 'SESSION' || Boolean(scope.session)) &&
    (scope.scope_type === 'TRIP' || scope.scope_type === 'ACTIVITY'
      ? Boolean(scope.scope_type === 'TRIP' || scope.target_id)
      : Boolean(scope.plan_date));
  const recommendations = useQuery({
    queryKey: ['dresscode-color-suggestions', tripId, JSON.stringify(scope)],
    queryFn: ({ signal }) => {
      if (!repository.recommendations) throw new Error('Dresscode colour suggestions unavailable');
      return repository.recommendations(tripId, scope, signal);
    },
    enabled: shown && Boolean(repository.recommendations) && scopeReady,
    staleTime: 60_000,
    retry: false,
  });
  const selected = new Set(selectedHexes.map((hex) => hex.toUpperCase()));
  const seen = new Set<string>();
  const suggestions = (recommendations.data?.colors ?? [])
    .filter((color) => {
      const hex = color.hex.toUpperCase();
      if (!color.name_vi.trim() || !/^#[0-9a-f]{6}$/i.test(hex) || seen.has(hex)) return false;
      seen.add(hex);
      return true;
    })
    .slice(0, 3);
  const colorButton = (key: string, color: ColorChoice, label: string, context?: string) => (
    <Button
      key={key}
      variant={selected.has(color.hex.toUpperCase()) ? 'secondary' : 'outline'}
      size="sm"
      aria-label={`${label} ${color.hex.toUpperCase()}`}
      aria-pressed={selected.has(color.hex.toUpperCase())}
      className="h-auto min-h-12 justify-start rounded-xl border-border px-3 py-2.5 text-left whitespace-normal aria-pressed:border-primary/30"
      onClick={() => onPick({ name_vi: color.name_vi, hex: color.hex.toUpperCase() })}
    >
      <span
        aria-hidden="true"
        className="size-5 shrink-0 rounded-md border border-border"
        style={{ backgroundColor: color.hex }}
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        {context && (
          <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
            {context}
          </span>
        )}
      </span>
    </Button>
  );
  return (
    <div className="grid gap-2">
      <Button
        variant="outline"
        size="sm"
        aria-expanded={shown}
        aria-controls={panel}
        className="min-h-10 justify-self-start rounded-xl border-border px-3"
        onClick={() => setShown((value) => !value)}
      >
        <Palette className="size-4" aria-hidden="true" />
        {english ? 'Colour suggestions' : 'Gợi ý màu'}
      </Button>
      {shown && (
        <section
          id={panel}
          aria-labelledby={heading}
          className="grid gap-2 rounded-2xl border border-border bg-surface-muted/60 p-3 text-sm"
        >
          <h4 id={heading} className="text-sm font-semibold text-ink">
            {english ? 'Top 3 suggested colours' : 'Top 3 màu được gợi ý'}
          </h4>
          <p className="text-xs text-muted-foreground">
            {english
              ? 'Choose a suggested colour or enter your own colour.'
              : 'Chọn màu được gợi ý hoặc nhập màu riêng.'}
          </p>
          {suggestions.length > 0 && (
            <div
              role="group"
              aria-label={english ? 'Suggested colours' : 'Màu được gợi ý'}
              className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            >
              {suggestions.map((color) =>
                colorButton(color.id, color, color.name_vi, color.context_label),
              )}
            </div>
          )}
          {!scopeReady && (
            <p className="text-xs text-muted-foreground">
              {english
                ? 'Choose a scope and its activities to see colour suggestions.'
                : 'Chọn phạm vi và hoạt động để xem màu gợi ý.'}
            </p>
          )}
          {recommendations.isFetching && (
            <p role="status" className="text-xs text-muted-foreground">
              {english ? 'Loading colour suggestions…' : 'Đang tải màu gợi ý…'}
            </p>
          )}
          {scopeReady &&
            !recommendations.isFetching &&
            !recommendations.isError &&
            !suggestions.length && (
              <p className="text-xs text-muted-foreground">
                {english
                  ? 'No colour suggestions are available for this scope. You can enter your own colour.'
                  : 'Chưa có màu gợi ý cho phạm vi này. Bạn có thể nhập màu riêng.'}
              </p>
            )}
          {recommendations.isError && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs text-muted-foreground">
                {english
                  ? 'Suggestions are unavailable. You can still enter your own colour.'
                  : 'Chưa tải được gợi ý. Bạn vẫn có thể nhập màu riêng.'}
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="min-h-10 rounded-xl px-3"
                onClick={() => void recommendations.refetch()}
              >
                {copy.refresh}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
