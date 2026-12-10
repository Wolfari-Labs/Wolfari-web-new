import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { formatPlanDay } from '@/features/plan/format';
import { tripDates } from '@/features/plan/itinerary-model';
import type { Trip } from '@/features/trips/trips-repository';
import { cn } from '@/lib/utils';
import { useDresscodeCopy } from './dresscode-copy';
import { outfitDisplayName } from './dresscode-model';
import { loadDresscodeSuggestions } from './dresscode-suggestion-model';
import { DresscodeScopeFields } from './dresscode-scope-fields';
import { isDresscodeScopeValid } from './dresscode-scope-model';
import { findDresscodeScopeConflict } from './dresscode-scope-conflict';
import { OutfitThumbnail } from './outfit-thumbnail';
import type {
  DresscodeRepository,
  OutfitColor,
  OutfitSuggestion,
  Scope,
  Workflow,
} from './dresscode-types';
import styles from './dresscode-suggestion-flow.module.css';
import editorStyles from './dresscode-editor.module.css';

export interface DresscodeSuggestionChoice {
  scope: Scope;
  outfit: OutfitSuggestion;
  color: OutfitColor;
}

export function DresscodeSuggestionFlow({
  state,
  trip,
  repository,
  open = true,
  disabled,
  canDismiss,
  onChoose,
  onClose,
  onCloseAutoFocus,
}: {
  state: Workflow;
  trip: Trip;
  repository: DresscodeRepository;
  open?: boolean;
  disabled: boolean;
  canDismiss: boolean;
  onChoose: (choice: DresscodeSuggestionChoice) => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const dates = tripDates(trip);
  const [scope, setScope] = useState<Scope>({
    scope_type: 'TRIP',
    plan_date: dates[0] ?? '',
    session: 'MORNING',
    target_id: '',
    selection_mode: 'ALL',
    activity_ids: [],
  });
  const [requestedScope, setRequestedScope] = useState<Scope | null>(null);
  const stageFocus = useRef<'scope' | 'results' | null>(null);
  const [selection, setSelection] = useState<{
    context: string;
    outfitId: string;
    colorHex: string;
  } | null>(null);
  const scopeValid = isDresscodeScopeValid(scope, state, dates);
  const scopeConflict = scopeValid ? findDresscodeScopeConflict(scope, state) : null;
  const requestStillValid = requestedScope && isDresscodeScopeValid(requestedScope, state, dates);
  const requestedConflict =
    requestedScope && requestStillValid ? findDresscodeScopeConflict(requestedScope, state) : null;
  const context = JSON.stringify([trip.id, state.plan_version, requestedScope]);
  const suggestions = useQuery({
    queryKey: ['dresscode-suggestion-preview', trip.id, state.plan_version, requestedScope],
    queryFn: ({ signal }) => {
      if (!requestedScope) throw new Error('Dresscode scope required');
      return loadDresscodeSuggestions(
        repository,
        trip.id,
        requestedScope,
        state.plan_version,
        signal,
      );
    },
    enabled: open && Boolean(requestStillValid) && !requestedConflict && !disabled,
    staleTime: 60_000,
    retry: false,
  });
  const looks = (suggestions.data?.looks ?? []).slice(0, 3);
  const selected =
    !suggestions.isFetching &&
    !suggestions.isError &&
    requestStillValid &&
    !requestedConflict &&
    selection?.context === context
      ? looks.find(
          (look) => look.outfit.id === selection.outfitId && look.color.hex === selection.colorHex,
        )
      : undefined;
  const resetSuggestions = () => {
    if (requestedScope) stageFocus.current = 'scope';
    setRequestedScope(null);
    setSelection(null);
  };
  const scopeLabel = requestedScope
    ? [
        copy.scopes[requestedScope.scope_type],
        requestedScope.plan_date ? formatPlanDay(requestedScope.plan_date, language) : null,
        requestedScope.session ? copy.sessions[requestedScope.session] : null,
        requestedScope.scope_type === 'ACTIVITY'
          ? state.activities.find((activity) => activity.id === requestedScope.target_id)?.title
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const requestSuggestions = () => {
    if (disabled || !scopeValid || scopeConflict) return;
    stageFocus.current = 'results';
    setSelection(null);
    setRequestedScope({
      scope_type: scope.scope_type,
      selection_mode: scope.scope_type === 'ACTIVITY' ? 'ALL' : scope.selection_mode,
      activity_ids: scope.scope_type === 'ACTIVITY' ? [] : [...scope.activity_ids],
      ...(scope.scope_type === 'DAY' || scope.scope_type === 'SESSION'
        ? { plan_date: scope.plan_date }
        : {}),
      ...(scope.scope_type === 'SESSION' ? { session: scope.session } : {}),
      ...(scope.scope_type === 'ACTIVITY' ? { target_id: scope.target_id } : {}),
    });
  };
  const choose = () => {
    if (disabled || !selected || !requestedScope) return;
    onChoose({
      scope: requestedScope,
      outfit: selected.outfit,
      color: selected.color,
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (!open && canDismiss) onClose();
      }}
    >
      <DialogContent
        title={
          <>
            <span className={editorStyles.overline} aria-hidden="true">
              <Sparkles aria-hidden="true" />
              {english ? 'Outfit suggestions' : 'Gợi ý trang phục'}
            </span>
            <span className={editorStyles.dialogTitle}>{copy.add}</span>
          </>
        }
        description={
          !requestedScope
            ? english
              ? 'Step 1/2 · Choose when the dress code applies.'
              : 'Bước 1/2 · Xác định thời điểm áp dụng.'
            : english
              ? 'Step 2/2 · Choose one of the top three suggestions before deciding how to create it.'
              : 'Bước 2/2 · Chọn một trong 3 gợi ý trước khi thêm trực tiếp hoặc tạo bình chọn.'
        }
        className={editorStyles.dialog}
        closeDisabled={!canDismiss}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <div className={editorStyles.form}>
          <div className={editorStyles.stepTrack}>
            <ol
              className={editorStyles.steps}
              aria-label={english ? 'Suggestion steps' : 'Các bước nhận gợi ý'}
            >
              <li
                className={!requestedScope ? editorStyles.activeStep : editorStyles.completedStep}
                aria-current={!requestedScope ? 'step' : undefined}
              >
                <b>{!requestedScope ? '1' : <Check aria-hidden="true" />}</b>
                {english ? 'Scope' : 'Phạm vi áp dụng'}
              </li>
              <li className={editorStyles.stepConnector} aria-hidden="true" />
              <li
                className={requestedScope ? editorStyles.activeStep : undefined}
                aria-current={requestedScope ? 'step' : undefined}
              >
                <b>2</b>
                {english ? 'Choose a suggestion' : 'Chọn gợi ý'}
              </li>
            </ol>
          </div>
          <div className={editorStyles.scrollBody}>
            {!requestedScope ? (
              <fieldset disabled={disabled} className={editorStyles.scopeStage}>
                <DresscodeScopeFields
                  state={state}
                  dates={dates}
                  scope={scope}
                  onChange={(next) => {
                    setScope(next);
                    setSelection(null);
                  }}
                  headingRef={(heading) => {
                    if (heading && stageFocus.current === 'scope') {
                      heading.focus();
                      stageFocus.current = null;
                    }
                  }}
                />
                {scopeConflict && (
                  <p className={styles.feedback} role="alert">
                    {scopeConflict.title} · {copy.scopeOccupied}
                  </p>
                )}
              </fieldset>
            ) : (
              <div className={styles.results}>
                <div className={styles.resultsHeading}>
                  <div>
                    <h3
                      tabIndex={-1}
                      ref={(heading) => {
                        if (heading && stageFocus.current === 'results') {
                          heading.focus();
                          stageFocus.current = null;
                        }
                      }}
                    >
                      {english ? 'Suggested outfits' : 'Phong cách gợi ý'}
                    </h3>
                    <p>{scopeLabel}</p>
                  </div>
                  <Button size="sm" variant="ghost" disabled={disabled} onClick={resetSuggestions}>
                    <ArrowLeft aria-hidden="true" />
                    {english ? 'Change scope' : 'Đổi phạm vi'}
                  </Button>
                </div>
                {!requestStillValid || requestedConflict ? (
                  <p className={styles.feedback} role="status">
                    {english
                      ? 'This scope is no longer available. Choose it again to get current suggestions.'
                      : 'Phạm vi này không còn khả dụng. Hãy chọn lại phạm vi để xem gợi ý mới.'}
                  </p>
                ) : suggestions.isFetching || suggestions.isPending ? (
                  <p className={styles.feedback} role="status">
                    <Sparkles aria-hidden="true" />
                    {english ? 'Finding matching outfits…' : 'Đang tìm phong cách phù hợp…'}
                  </p>
                ) : suggestions.isError ? (
                  <div className={styles.feedback} role="alert">
                    <p>
                      {english
                        ? 'Suggestions could not be loaded. Try again or change the scope.'
                        : 'Chưa tải được gợi ý. Bạn có thể thử lại hoặc đổi phạm vi.'}
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disabled}
                      onClick={() => void suggestions.refetch()}
                    >
                      <RefreshCw aria-hidden="true" />
                      {english ? 'Try again' : 'Thử lại'}
                    </Button>
                  </div>
                ) : looks.length === 0 ? (
                  <p className={styles.feedback} role="status">
                    {english
                      ? 'There are no complete style and colour suggestions for this scope yet. Change the scope to see other suggestions.'
                      : 'Chưa có đủ phong cách và màu phù hợp cho phạm vi này. Bạn có thể đổi phạm vi để xem gợi ý khác.'}
                  </p>
                ) : (
                  <>
                    <p className={styles.hint}>
                      {english
                        ? 'The highest-scoring styles, paired with the primary colour recommended for the selected scope.'
                        : 'Các phong cách có điểm cao, đi kèm màu chủ đạo phù hợp với phạm vi đã chọn.'}
                    </p>
                    <div
                      className={styles.grid}
                      role="group"
                      aria-label={english ? 'Suggested clothing styles' : 'Phong cách gợi ý'}
                    >
                      {looks.map(({ outfit, color }) => {
                        const picked =
                          selected?.outfit.id === outfit.id && selected.color.hex === color.hex;
                        return (
                          <button
                            key={`${outfit.id}:${color.hex}`}
                            type="button"
                            className={cn(styles.card, picked && styles.selected)}
                            aria-label={`${english ? 'Choose' : 'Chọn'} ${outfitDisplayName(outfit.name)}`}
                            aria-pressed={picked}
                            disabled={disabled}
                            onClick={() =>
                              setSelection({
                                context,
                                outfitId: outfit.id,
                                colorHex: color.hex,
                              })
                            }
                          >
                            <span className={styles.photo}>
                              <OutfitThumbnail
                                name={outfit.name}
                                repository={repository}
                                tripId={trip.id}
                                version={state.plan_version}
                                mediaId={outfit.media_ids?.[0]}
                                referenceImage={outfit.reference_image}
                                fit="cover"
                                className={styles.thumbnail}
                              />
                              {picked && (
                                <span className={styles.check} aria-hidden="true">
                                  <Check />
                                </span>
                              )}
                            </span>
                            <span className={styles.cardBody}>
                              <strong>{outfitDisplayName(outfit.name)}</strong>
                              <span className={styles.color}>
                                <i style={{ backgroundColor: color.hex }} aria-hidden="true" />
                                {color.name_vi || color.hex}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          <footer className={editorStyles.footer}>
            <button
              type="button"
              className={editorStyles.backButton}
              disabled={disabled || (!requestedScope && !canDismiss)}
              onClick={requestedScope ? resetSuggestions : onClose}
            >
              <ArrowLeft aria-hidden="true" />
              {requestedScope ? (english ? 'Scope' : 'Phạm vi') : english ? 'Back' : 'Quay lại'}
            </button>
            <div className={editorStyles.footerActions}>
              {!requestedScope ? (
                <Button
                  key="request-suggestions"
                  type="button"
                  className={editorStyles.primaryButton}
                  disabled={disabled || !scopeValid || Boolean(scopeConflict)}
                  onClick={requestSuggestions}
                >
                  <Sparkles aria-hidden="true" />
                  {english ? 'See suggestions' : 'Xem gợi ý'}
                  <ArrowRight aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  key="choose-suggestion"
                  type="button"
                  className={editorStyles.primaryButton}
                  disabled={disabled || !selected}
                  onClick={choose}
                >
                  {english ? 'Continue' : 'Tiếp tục'}
                  <ArrowRight aria-hidden="true" />
                </Button>
              )}
            </div>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
