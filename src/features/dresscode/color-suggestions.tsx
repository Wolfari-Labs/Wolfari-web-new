import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { COLOR_HEX } from '@/features/plan/dress-ideas';
import { useDresscodeCopy } from './dresscode-copy';
import type { DresscodeRepository, Scope } from './dresscode-types';

type ColorChoice = { name_vi: string; hex: string };
const BASIC_COLORS = [
  { id: 'white', name_vi: 'Trắng', name_en: 'White' },
  { id: 'cream', name_vi: 'Kem', name_en: 'Cream' },
  { id: 'beige', name_vi: 'Be', name_en: 'Beige' },
  { id: 'sky', name_vi: 'Xanh da trời', name_en: 'Sky blue' },
  { id: 'navy', name_vi: 'Xanh navy', name_en: 'Navy' },
  { id: 'purple', name_vi: 'Tím', name_en: 'Purple' },
  { id: 'moss', name_vi: 'Xanh rêu', name_en: 'Moss green' },
  { id: 'black', name_vi: 'Đen', name_en: 'Black' },
] as const;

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
    enabled: Boolean(repository.recommendations) && scopeReady,
    staleTime: 60_000,
    retry: false,
  });
  const selected = new Set(selectedHexes.map((hex) => hex.toUpperCase()));
  const suggestions = (recommendations.data?.colors ?? []).filter(
    (color) => color.name_vi.trim() && /^#[0-9a-f]{6}$/i.test(color.hex),
  );
  const suggestedHexes = new Set(suggestions.map((color) => color.hex.toUpperCase()));
  const colorButton = (key: string, color: ColorChoice, label: string, context?: string) => (
    <Button
      key={key}
      variant={selected.has(color.hex.toUpperCase()) ? 'secondary' : 'outline'}
      size="sm"
      aria-label={`${label} ${color.hex.toUpperCase()}`}
      aria-pressed={selected.has(color.hex.toUpperCase())}
      className="h-auto min-h-10 justify-start rounded-xl px-2.5 py-2 text-left whitespace-normal"
      onClick={() => onPick({ name_vi: color.name_vi, hex: color.hex.toUpperCase() })}
    >
      <span
        aria-hidden="true"
        className="size-5 shrink-0 rounded-md border border-border"
        style={{ backgroundColor: color.hex }}
      />
      <span className="min-w-0">
        <span className="block text-xs font-semibold">{label}</span>
        {context && (
          <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
            {context}
          </span>
        )}
      </span>
    </Button>
  );
  return (
    <section
      aria-labelledby={heading}
      className="grid gap-2 rounded-xl border border-border bg-surface-muted/50 p-3 text-sm"
    >
      <h4 id={heading} className="flex items-center gap-2 font-semibold">
        <Palette className="size-4" aria-hidden="true" />
        {english ? 'Quick colour choices' : 'Chọn nhanh màu sắc'}
      </h4>
      <p className="text-xs text-muted-foreground">
        {english
          ? 'Pick a swatch or enter your own colour. Each option has one main colour.'
          : 'Chọn ô màu hoặc nhập màu riêng. Mỗi phương án có một màu chính.'}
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
      <div
        role="group"
        aria-label={english ? 'Basic colour palette' : 'Bảng màu cơ bản'}
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {BASIC_COLORS.filter((color) => !suggestedHexes.has(COLOR_HEX[color.id])).map((color) =>
          colorButton(
            color.id,
            { name_vi: color.name_vi, hex: COLOR_HEX[color.id] },
            english ? color.name_en : color.name_vi,
          ),
        )}
      </div>
      {recommendations.isFetching && (
        <p role="status" className="text-xs text-muted-foreground">
          {english ? 'Loading colour suggestions…' : 'Đang tải màu gợi ý…'}
        </p>
      )}
      {recommendations.isError && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground">
            {english
              ? 'Suggestions are unavailable. You can still use the basic palette or a custom colour.'
              : 'Chưa tải được gợi ý. Bạn vẫn có thể dùng bảng màu cơ bản hoặc nhập màu riêng.'}
          </p>
          <Button variant="ghost" size="sm" onClick={() => void recommendations.refetch()}>
            {copy.refresh}
          </Button>
        </div>
      )}
    </section>
  );
}
