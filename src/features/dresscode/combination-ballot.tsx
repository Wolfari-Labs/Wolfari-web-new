import type { KeyboardEvent } from 'react';
import { Check, UsersRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDresscodeCopy } from './dresscode-copy';
import { combinedOptions, outfitDisplayName } from './dresscode-model';
import { OutfitThumbnail } from './outfit-thumbnail';
import styles from './combination-ballot.module.css';
import type {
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
  readOnly = false,
  selectableIds,
  showResults = true,
}: {
  proposal: Proposal;
  state: Workflow;
  repository: DresscodeRepository;
  round?: Round;
  selectedId?: string;
  onSelect: (option: CombinedOption) => void;
  disabled?: boolean;
  readOnly?: boolean;
  selectableIds?: readonly string[];
  showResults?: boolean;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const tally =
    proposal.status === 'CANCELLED'
      ? round?.tally.COLOR
      : (proposal.ready_results.COLOR ?? round?.tally.COLOR);
  const pairs = combinedOptions(round?.questions ?? proposal.questions).sort(
    (a, b) => (tally?.counts[b.color.id] ?? 0) - (tally?.counts[a.color.id] ?? 0),
  );
  const canSelect = (pair: CombinedOption) =>
    !readOnly && !disabled && (!selectableIds || selectableIds.includes(pair.id));
  const focusable = pairs.filter(canSelect);
  const focusId = focusable.some((pair) => pair.id === selectedId) ? selectedId : focusable[0]?.id;
  const total = tally?.total_votes ?? 0;
  const replacementElectorate = proposal.replacement_vote?.eligible_voter_count;
  const electorate = replacementElectorate ?? round?.eligible_voter_count;

  return (
    <section className={styles.ballot}>
      <div className={styles.intro}>
        <h3 className={styles.heading}>
          {english ? 'Choose a dress code option' : 'Chọn phương án trang phục'}
        </h3>
        {readOnly && (
          <p className={styles.description}>
            {english
              ? 'Saved options and votes for this poll.'
              : 'Các phương án và phiếu bình chọn đã được lưu lại.'}
          </p>
        )}
      </div>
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
        aria-label={english ? 'Dress code options' : 'Phương án trang phục'}
        className={styles.options}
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
          const denominator = electorate ?? total;
          const percentage = denominator > 0 ? Math.round((count / denominator) * 100) : 0;
          const selected = selectedId === pair.id;
          const detailId = `combination-result-${proposal.id}-${pair.id}`;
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
                className={cn(styles.card, selected && styles.selected)}
              >
                <OutfitThumbnail
                  name={name}
                  repository={repository}
                  tripId={state.trip_id}
                  mediaId={garment.media_ids?.[0]}
                  referenceImage={garment.reference_image}
                  version={state.plan_version}
                  free={garment.value.mode === 'FREE'}
                  showPlaceholderCaption
                  className={styles.thumbnail}
                />
                <span className={styles.copy}>
                  <span className={styles.titleRow}>
                    <span className={styles.optionLabel}>
                      {copy.option} {index + 1}
                    </span>
                    <strong className={styles.name}>{name}</strong>
                  </span>
                  <span className={styles.details}>
                    <span className={styles.color}>
                      <span
                        aria-hidden="true"
                        className={styles.swatch}
                        style={{
                          background:
                            color.mode === 'FIXED'
                              ? color.primary_color.hex
                              : 'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)',
                        }}
                      />
                      <span className="break-words">{colorName}</span>
                    </span>
                    {showResults && (
                      <span id={detailId} className={styles.results}>
                        <span className={styles.votes}>
                          <UsersRound aria-hidden="true" />
                          {count} {copy.votes}
                        </span>
                        <span className={styles.track} aria-hidden="true">
                          <span className={styles.fill} style={{ width: `${percentage}%` }} />
                        </span>
                        <span className={styles.percentage}>
                          {percentage}%
                          {replacementElectorate !== undefined &&
                            (english ? ' of members' : ' thành viên')}
                        </span>
                      </span>
                    )}
                  </span>
                </span>
                <span aria-hidden="true" className={styles.check}>
                  {selected && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
