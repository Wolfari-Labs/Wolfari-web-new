import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Palette, Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDresscodeCopy } from './dresscode-copy';
import { outfitDisplayName } from './dresscode-model';
import { outfitScopeReady, useOutfitLibrary } from './outfit-context-model';
import type { DresscodeRepository, Scope } from './dresscode-types';
import styles from './dresscode-choice.module.css';

type ColorChoice = { name_vi: string; hex: string };
export function ColorSuggestions({
  repository,
  tripId,
  scope,
  onPick,
  selectedHexes = [],
  selectedOutfitIds = [],
  version = 0,
  variant = 'default',
  onCustom,
  onFree,
  freeSelected = false,
  currentColor,
  showEmptyMessage = true,
}: {
  repository: DresscodeRepository;
  tripId: string;
  scope: Scope;
  onPick: (color: ColorChoice) => void;
  selectedHexes?: readonly string[];
  selectedOutfitIds?: readonly string[];
  version?: number;
  variant?: 'default' | 'editor';
  onCustom?: () => void;
  onFree?: () => void;
  freeSelected?: boolean;
  currentColor?: ColorChoice;
  showEmptyMessage?: boolean;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const heading = useId();
  const panel = useId();
  const [expanded, setShown] = useState(false);
  const shown = variant === 'editor' || expanded;
  const scopeReady = outfitScopeReady(scope);
  const { library } = useOutfitLibrary(
    repository,
    tripId,
    scope,
    version,
    shown && selectedOutfitIds.length > 0,
  );
  const catalog = new Map(
    [...(library.data?.ranked_outfits ?? []), ...(library.data?.catalog ?? [])].map((outfit) => [
      outfit.id,
      outfit,
    ]),
  );
  const selectedOutfits = selectedOutfitIds
    .map((outfitId) => catalog.get(outfitId))
    .filter((outfit) => outfit !== undefined);
  const conceptColors = Array.from(
    {
      length: Math.min(
        8,
        Math.max(0, ...selectedOutfits.map((outfit) => outfit.recommended_colors?.length ?? 0)),
      ),
    },
    (_, index) =>
      selectedOutfits.flatMap((outfit) => {
        const color = outfit.recommended_colors?.[index];
        return color
          ? [
              {
                ...color,
                id: `concept-${outfit.id}-${color.hex}`,
                context_label: `${english ? 'From concept' : 'Theo concept'}: ${outfitDisplayName(outfit.name)}`,
              },
            ]
          : [];
      }),
  ).flat();
  const recommendations = useQuery({
    queryKey: [
      'dresscode-color-suggestions',
      tripId,
      JSON.stringify(scope),
      version,
      'concept-and-calculated-v1',
    ],
    queryFn: ({ signal }) => {
      if (!repository.recommendations) throw new Error('Dresscode colour suggestions unavailable');
      return repository.recommendations(tripId, scope, signal);
    },
    enabled: shown && Boolean(repository.recommendations) && scopeReady,
    staleTime: 60_000,
    retry: false,
  });
  const calculatedColors = (recommendations.data?.colors ?? []).map((color) => ({
    ...color,
    context_label:
      color.source === 'DSS'
        ? [english ? 'Calculated' : 'Theo công thức', color.context_label]
            .filter(Boolean)
            .join(' · ')
        : color.context_label,
  }));
  const candidates = Array.from(
    { length: Math.max(conceptColors.length, calculatedColors.length) },
    (_, index) => {
      const concept = conceptColors[index];
      const calculated = calculatedColors[index];
      return [...(concept ? [concept] : []), ...(calculated ? [calculated] : [])];
    },
  ).flat();
  const selected = new Set(selectedHexes.map((hex) => hex.toUpperCase()));
  const seen = new Set<string>();
  const suggestions = candidates
    .filter((color) => {
      const hex = color.hex.toUpperCase();
      if (!color.name_vi.trim() || !/^#[0-9a-f]{6}$/i.test(hex) || seen.has(hex)) return false;
      seen.add(hex);
      return true;
    })
    .slice(0, 3);
  const loading = library.isFetching || recommendations.isFetching;
  const customColor =
    currentColor &&
    !suggestions.some((color) => color.hex.toUpperCase() === currentColor.hex.toUpperCase())
      ? currentColor
      : undefined;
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
  if (variant === 'editor')
    return (
      <div className={styles.editor}>
        <div
          role="group"
          aria-label={english ? 'Suggested colours' : 'Màu được gợi ý'}
          className={styles.strip}
        >
          {suggestions.map((color) => {
            const chosen = selected.has(color.hex.toUpperCase());
            return (
              <button
                key={color.id}
                type="button"
                className={`${styles.tile} ${styles.colorTile}`}
                aria-label={`${color.name_vi} ${color.hex.toUpperCase()}`}
                aria-pressed={chosen}
                onClick={() => onPick({ name_vi: color.name_vi, hex: color.hex.toUpperCase() })}
              >
                <span
                  className={styles.swatch}
                  style={{ background: color.hex }}
                  aria-hidden="true"
                >
                  {chosen && <Check className="size-4" strokeWidth={3} />}
                </span>
                <strong>{color.name_vi}</strong>
                <small>
                  {color.id.startsWith('concept-')
                    ? english
                      ? 'From your style'
                      : 'Theo kiểu trang phục'
                    : english
                      ? 'For your destinations'
                      : 'Theo điểm đến'}
                </small>
              </button>
            );
          })}
          {onFree && (
            <button
              type="button"
              className={`${styles.tile} ${styles.colorTile}`}
              aria-label={copy.modes.FREE}
              aria-pressed={freeSelected}
              onClick={onFree}
            >
              <span className={`${styles.swatch} ${styles.freeSwatch}`} aria-hidden="true">
                {freeSelected ? (
                  <Check className="size-4" strokeWidth={3} />
                ) : (
                  <Palette className="size-5" />
                )}
              </span>
              <strong>{copy.modes.FREE}</strong>
              <small>{english ? 'Any colour is welcome' : 'Ai mặc màu nào cũng được'}</small>
            </button>
          )}
          {onCustom && (
            <button
              type="button"
              className={`${styles.tile} ${styles.colorTile} ${styles.customTile}`}
              aria-label={
                customColor
                  ? `${english ? 'Change colour' : 'Đổi màu'}: ${customColor.name_vi || customColor.hex}`
                  : english
                    ? 'Add a colour'
                    : 'Thêm màu'
              }
              aria-pressed={Boolean(customColor)}
              onClick={onCustom}
            >
              {customColor && (
                <span className={styles.colorEdit} aria-hidden="true">
                  <Pencil />
                </span>
              )}
              <span
                className={`${styles.swatch} ${customColor ? '' : styles.addSwatch}`}
                style={customColor ? { background: customColor.hex } : undefined}
                aria-hidden="true"
              >
                {customColor ? (
                  <Check className="size-4" strokeWidth={3} />
                ) : (
                  <Plus className="size-5" />
                )}
              </span>
              <strong>
                {customColor
                  ? customColor.name_vi || customColor.hex
                  : english
                    ? 'Add a colour'
                    : 'Thêm màu'}
              </strong>
              <small>
                {customColor
                  ? english
                    ? 'Click to change colour'
                    : 'Bấm để đổi màu'
                  : english
                    ? 'Create your own colour'
                    : 'Tạo màu mới'}
              </small>
            </button>
          )}
        </div>
        <div className={styles.feedback}>
          {!scopeReady && (
            <p>
              {english
                ? 'Choose the itinerary items to see matching colours.'
                : 'Chọn các điểm trong lịch trình để xem màu gợi ý.'}
            </p>
          )}
          {loading && (
            <p role="status">
              {english ? 'Finding matching colours…' : 'Đang tìm màu sắc phù hợp…'}
            </p>
          )}
          {showEmptyMessage &&
            scopeReady &&
            !loading &&
            !recommendations.isError &&
            !suggestions.length && (
              <p>
                {english
                  ? 'No suggestions yet. You can add your own colour.'
                  : 'Chưa có màu gợi ý. Bạn có thể thêm màu riêng.'}
              </p>
            )}
          {recommendations.isError && (
            <div className="flex flex-wrap items-center gap-2">
              <p>
                {english
                  ? 'Suggestions could not be loaded. You can add your own colour.'
                  : 'Chưa tải được gợi ý. Bạn có thể thêm màu riêng.'}
              </p>
              <Button variant="ghost" size="sm" onClick={() => void recommendations.refetch()}>
                {copy.refresh}
              </Button>
            </div>
          )}
          {library.isError && (
            <div className="flex flex-wrap items-center gap-2">
              <p>
                {english
                  ? 'Style colours could not be loaded.'
                  : 'Chưa tải được màu theo kiểu trang phục.'}
              </p>
              <Button variant="ghost" size="sm" onClick={() => void library.refetch()}>
                {copy.refresh}
              </Button>
            </div>
          )}
        </div>
      </div>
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
            {english ? 'Suggested primary colours' : 'Màu chủ đạo được gợi ý'}
          </h4>
          <p className="text-xs text-muted-foreground">
            {english
              ? 'Up to three colours from your selected concepts and the destination colour ranking. Choose a suggestion or create your own colour.'
              : 'Tối đa 3 màu từ concept đã chọn và kết quả tính theo công thức cho điểm đến. Chọn màu gợi ý hoặc tự tạo màu riêng.'}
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
          {loading && (
            <p role="status" className="text-xs text-muted-foreground">
              {english ? 'Loading colour suggestions…' : 'Đang tải màu gợi ý…'}
            </p>
          )}
          {showEmptyMessage &&
            scopeReady &&
            !loading &&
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
                  ? 'Calculated suggestions are unavailable. You can still choose a concept colour or enter your own colour.'
                  : 'Chưa tải được gợi ý theo công thức. Bạn vẫn có thể chọn màu concept hoặc nhập màu riêng.'}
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
