import { useState, type KeyboardEvent } from 'react';
import { Check, Palette } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDresscodeCopy } from './dresscode-copy';
import { combinedOptions, outfitDisplayName } from './dresscode-model';
import { OutfitThumbnail } from './outfit-thumbnail';
import { ReferenceGallery } from './reference-media';
import type {
  Command,
  CombinedOption,
  DresscodeRepository,
  Proposal,
  Round,
  Workflow,
} from './dresscode-types';

function navigateCombinations(event: KeyboardEvent<HTMLDivElement>) {
  if (!(event.target instanceof HTMLButtonElement) || event.target.getAttribute('role') !== 'radio')
    return;
  const movement = ['ArrowRight', 'ArrowDown'].includes(event.key)
    ? 1
    : ['ArrowLeft', 'ArrowUp'].includes(event.key)
      ? -1
      : 0;
  if (!movement && event.key !== 'Home' && event.key !== 'End') return;
  const cards = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
  ].filter((card) => !card.disabled);
  if (!cards.length) return;
  event.preventDefault();
  const index = cards.indexOf(event.target);
  const next =
    event.key === 'Home'
      ? cards[0]
      : event.key === 'End'
        ? cards.at(-1)
        : cards[(index + movement + cards.length) % cards.length];
  next?.focus();
  if (next?.getAttribute('aria-checked') !== 'true') next?.click();
}

/** One radio is one complete outfit: its style and colour always travel together. */
export function CombinationBallot({
  proposal,
  state,
  repository,
  round,
  selectedId,
  onSelect,
  disabled = false,
  selectableIds,
  showResults = true,
  onCommand,
}: {
  proposal: Proposal;
  state: Workflow;
  repository: DresscodeRepository;
  round?: Round;
  selectedId?: string;
  onSelect: (option: CombinedOption) => void;
  disabled?: boolean;
  selectableIds?: readonly string[];
  showResults?: boolean;
  onCommand?: (command: Command) => Promise<void>;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const pairs = combinedOptions(round?.questions ?? proposal.questions);
  const canSelect = (pair: CombinedOption) =>
    !disabled && (!selectableIds || selectableIds.includes(pair.id));
  const focusable = pairs.filter(canSelect);
  const focusId = focusable.some((pair) => pair.id === selectedId) ? selectedId : focusable[0]?.id;
  const tally = proposal.ready_results.COLOR ?? round?.tally.COLOR;
  const total = tally?.total_votes ?? 0;

  return (
    <section className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold">
          {english ? 'Complete dress code options' : 'Các phương án Dresscode'}
        </h3>
        <span className="text-xs text-muted-foreground">
          {pairs.length} {english ? 'options' : 'phương án'}
          {showResults && ` · ${total} ${copy.votes}`}
        </span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {english
          ? 'Choose one complete option, including its clothing style and colour.'
          : 'Chọn một phương án hoàn chỉnh gồm kiểu trang phục và màu sắc.'}
      </p>
      {!pairs.length && (
        <p role="alert" className="text-sm text-danger">
          {english
            ? 'These outfit options are incomplete. Reload to check the current poll.'
            : 'Phương án chưa đủ kiểu trang phục và màu. Hãy tải lại để kiểm tra bình chọn.'}
        </p>
      )}
      <div
        role="radiogroup"
        tabIndex={-1}
        aria-label={english ? 'Dress code options' : 'Phương án Dresscode'}
        className="grid min-w-0 gap-2.5"
        onKeyDown={navigateCombinations}
      >
        {pairs.map((pair, index) => {
          const garment = pair.garment;
          const name =
            'name' in garment.value
              ? outfitDisplayName(garment.value.name)
              : copy.modes[garment.value.mode];
          const color = pair.color.value;
          const colorName =
            color.mode === 'FIXED'
              ? color.primary_color.name_vi
              : english
                ? 'Any colour'
                : 'Màu tự do';
          const count = tally?.counts[pair.color.id] ?? 0;
          const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
          const selected = selectedId === pair.id;
          const detailId = `combination-result-${proposal.id}-${pair.id}`;
          const hasImages = Boolean(garment.media_ids?.length);
          return (
            <div key={pair.id} className="grid min-w-0 gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`${name} · ${colorName}`}
                aria-describedby={showResults ? detailId : undefined}
                disabled={!canSelect(pair)}
                tabIndex={focusId === pair.id ? 0 : -1}
                onClick={() => onSelect(pair)}
                className={cn(
                  'relative flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl border p-3 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none disabled:cursor-default',
                  selected
                    ? 'border-primary/50 bg-primary-soft/60'
                    : 'border-border bg-surface enabled:hover:bg-surface-muted',
                )}
              >
                <OutfitThumbnail
                  name={name}
                  repository={repository}
                  tripId={state.trip_id}
                  mediaId={garment.media_ids?.[0]}
                  referenceImage={garment.reference_image}
                  version={state.plan_version}
                  free={garment.value.mode === 'FREE'}
                  className="h-16 w-14 rounded-xl"
                />
                <span className="grid min-w-0 flex-1 gap-1.5">
                  <span className="text-[10px] font-semibold tracking-wide text-muted-foreground">
                    {copy.option} {index + 1}
                  </span>
                  <strong className="text-sm leading-snug break-words text-ink">{name}</strong>
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      aria-hidden="true"
                      className="grid size-4 shrink-0 place-items-center rounded-full border border-border"
                      style={{
                        background:
                          color.mode === 'FIXED'
                            ? color.primary_color.hex
                            : 'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)',
                      }}
                    >
                      {color.mode !== 'FIXED' && <Palette className="size-2.5 text-white" />}
                    </span>
                    <span className="break-words">{colorName}</span>
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full border',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-surface',
                  )}
                >
                  {selected && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </button>
              {showResults && (
                <div id={detailId} className="grid gap-1 px-1">
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>
                      {count} {copy.votes}
                    </span>
                    <span>{percentage}%</span>
                  </div>
                  <span
                    className="block h-1 overflow-hidden rounded-full bg-surface-muted"
                    aria-hidden="true"
                  >
                    <span
                      className="block h-full rounded-full bg-primary/65"
                      style={{ width: `${percentage}%` }}
                    />
                  </span>
                </div>
              )}
              {hasImages && (
                <div className="px-1">
                  <button
                    type="button"
                    aria-expanded={Boolean(expanded[pair.id])}
                    className="text-xs text-muted-foreground underline underline-offset-2"
                    onClick={() => setExpanded((old) => ({ ...old, [pair.id]: !old[pair.id] }))}
                  >
                    {copy.images} · {name}
                  </button>
                  {expanded[pair.id] && (
                    <div className="mt-2">
                      <ReferenceGallery
                        repository={repository}
                        tripId={state.trip_id}
                        mediaIds={garment.media_ids ?? []}
                        version={state.plan_version}
                        owner={state.permissions.can_confirm}
                        disabled={disabled}
                        onCommand={onCommand}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
