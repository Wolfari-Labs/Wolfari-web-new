import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Image, Info, Pencil, Plus, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDresscodeCopy } from './dresscode-copy';
import { OutfitCard } from './outfit-card';
import { OutfitLibraryDialog } from './outfit-library-dialog';
import { visibleOutfitLibrary } from './outfit-library-model';
import { outfitScopeReady, useOutfitLibrary } from './outfit-context-model';
import { outfitDisplayName } from './dresscode-model';
import type {
  DresscodeRepository,
  Activity,
  OutfitReferenceImage,
  OutfitSuggestion,
  Scope,
} from './dresscode-types';
import styles from './dresscode-choice.module.css';

export type OutfitIdea =
  | {
      outfit_id: string;
      name: string;
      accepted_variants?: string[];
      media_ids?: string[];
      reference_image?: OutfitReferenceImage | null;
    }
  | { mode: 'FREE' };
const folded = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase('vi');

export function OutfitSuggestions({
  repository,
  tripId,
  scope,
  onPick,
  selectedNames = [],
  activities = [],
  freeSelected = false,
  version = 0,
  poll = false,
  variant = 'default',
  onCustom,
  customStyle,
}: {
  repository: DresscodeRepository;
  tripId: string;
  scope: Scope;
  onPick: (idea: OutfitIdea) => void;
  selectedNames?: readonly string[];
  activities?: readonly Pick<Activity, 'id' | 'title'>[];
  freeSelected?: boolean;
  version?: number;
  poll?: boolean;
  variant?: 'default' | 'editor';
  onCustom?: () => void;
  customStyle?: string;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const heading = useId();
  const panel = useId();
  const [expanded, setShown] = useState(false);
  const [libraryContext, setLibraryContext] = useState<string | null>(null);
  const shown = variant === 'editor' || expanded;
  const noticesHeading = useId();
  const scopeKey = JSON.stringify(scope);
  const scopeReady = outfitScopeReady(scope);
  const { library, contextKey } = useOutfitLibrary(repository, tripId, scope, version, shown);
  const notices = useQuery({
    queryKey: ['dresscode-notices', tripId, scopeKey],
    queryFn: ({ signal }) => {
      if (!repository.notices) throw new Error('Dresscode guidance unavailable');
      return repository.notices(tripId, scope, signal);
    },
    enabled: variant !== 'editor' && shown && Boolean(repository.notices) && scopeReady,
    retry: false,
  });
  const data = notices.data as
    | { by_activity?: { activity_id: string; all?: { title: string; message: string }[] }[] }
    | undefined;
  const messages = new Map<string, string>();
  for (const activity of data?.by_activity ?? []) {
    if (scope.selection_mode === 'SELECTED' && !scope.activity_ids.includes(activity.activity_id))
      continue;
    for (const notice of activity.all ?? [])
      messages.set(`${notice.title}:${notice.message}`, notice.message);
  }
  const selected = new Set(selectedNames.map(folded));
  const outfits = (library.data?.ranked_outfits ?? []).slice(0, 3);
  const catalog =
    scopeReady && !library.isError
      ? [
          ...new Map(
            (library.data?.catalog ?? [])
              .filter((outfit) => outfit.id?.trim() && outfit.name?.trim())
              .map((outfit) => [outfit.id, outfit]),
          ).values(),
        ]
      : [];
  const visibleCatalog = visibleOutfitLibrary(catalog);
  const previewOutfits = outfits;
  const selectedLibraryOutfits = catalog.filter(
    (outfit) =>
      selected.has(folded(outfit.name)) &&
      !previewOutfits.some((preview) => preview.id === outfit.id),
  );
  const editorOutfits = [
    ...previewOutfits.slice(0, Math.max(0, previewOutfits.length - selectedLibraryOutfits.length)),
    ...selectedLibraryOutfits,
  ];
  const pick = (idea: OutfitSuggestion) => {
    onPick({
      outfit_id: idea.id,
      name: idea.name,
      ...(idea.accepted_variants ? { accepted_variants: [...idea.accepted_variants] } : {}),
      ...(idea.media_ids ? { media_ids: [...idea.media_ids] } : {}),
      ...(idea.reference_image ? { reference_image: idea.reference_image } : {}),
    });
  };
  const outfitCard = (outfit: OutfitSuggestion) => (
    <div key={outfit.id} className="grid content-start gap-2">
      <OutfitCard
        name={outfit.name}
        selected={selected.has(folded(outfit.name))}
        onSelect={() => pick(outfit)}
        repository={repository}
        tripId={tripId}
        mediaId={outfit.media_ids?.[0]}
        referenceImage={outfit.reference_image}
        version={version}
      />
      {outfit.reason && <p className="px-1 text-xs text-muted-foreground">{outfit.reason}</p>}
      {typeof outfit.coverage === 'number' && scope.scope_type !== 'ACTIVITY' && (
        <p className="px-1 text-xs text-muted-foreground">
          {english
            ? `Suitable for ${Math.round(outfit.coverage * 100)}% of the time at itinerary stops.`
            : `Phù hợp với ${Math.round(outfit.coverage * 100)}% thời lượng các điểm ghé.`}
        </p>
      )}
      {outfit.review_required && (
        <p className="px-1 text-xs text-warning">
          {english
            ? 'Check the destination clothing rules.'
            : 'Cần kiểm tra quy định trang phục tại nơi ghé.'}
        </p>
      )}
      {outfit.warnings?.map((warning) => (
        <p key={warning} className="px-1 text-xs text-muted-foreground">
          {warning}
        </p>
      ))}
      {Boolean(outfit.missing_context_activity_ids?.length) && (
        <p className="px-1 text-xs text-muted-foreground">
          {english ? 'Not enough information to assess ' : 'Chưa đủ thông tin để đánh giá '}
          {activities
            .filter((activity) => outfit.missing_context_activity_ids?.includes(activity.id))
            .map((activity) => activity.title)
            .join(' · ') || outfit.missing_context_activity_ids?.length}
        </p>
      )}
      {Boolean(outfit.not_recommended_activity_ids?.length) && (
        <p className="px-1 text-xs text-muted-foreground">
          {english ? 'Not recommended at: ' : 'Chưa phù hợp tại: '}
          {activities
            .filter((activity) => outfit.not_recommended_activity_ids?.includes(activity.id))
            .map((activity) => activity.title)
            .join(' · ') || outfit.not_recommended_activity_ids?.length}
        </p>
      )}
      {Boolean(outfit.matched_activity_ids?.length) && (
        <p className="px-1 text-xs text-muted-foreground">
          {english ? 'Relevant to: ' : 'Phù hợp tại: '}
          {activities
            .filter((activity) => outfit.matched_activity_ids?.includes(activity.id))
            .map((activity) => activity.title)
            .join(' · ') ||
            `${outfit.matched_activity_ids?.length} ${english ? 'itinerary items' : 'mục lịch trình'}`}
        </p>
      )}
    </div>
  );
  if (variant === 'editor')
    return (
      <div className={styles.editor}>
        <div className={styles.choiceToolbar}>
          <h4>
            <Image aria-hidden="true" />
            {english ? 'Clothing style' : 'Kiểu trang phục'}
          </h4>
          {visibleCatalog.length > 0 && (
            <button type="button" onClick={() => setLibraryContext(contextKey)}>
              {english ? 'View library' : 'Xem thư viện'} ({visibleCatalog.length})
            </button>
          )}
        </div>
        <div role="group" aria-label={copy.garment} className={styles.strip}>
          {editorOutfits.map((outfit) => (
            <div key={outfit.id} className={styles.conceptTile}>
              <OutfitCard
                name={outfit.name}
                selected={selected.has(folded(outfit.name))}
                onSelect={() => pick(outfit)}
                repository={repository}
                tripId={tripId}
                mediaId={outfit.media_ids?.[0]}
                referenceImage={outfit.reference_image}
                version={version}
                showCaption={false}
                className={styles.outfitButton}
                title={outfit.reason}
              />
            </div>
          ))}
          <button
            type="button"
            className={styles.tile}
            aria-label={copy.modes.FREE}
            aria-pressed={freeSelected}
            onClick={() => onPick({ mode: 'FREE' })}
          >
            <span className={styles.iconPhoto}>
              <Sparkles className="size-6" aria-hidden="true" />
            </span>
            {freeSelected && (
              <span className={styles.check}>
                <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
              </span>
            )}
            <strong>{copy.modes.FREE}</strong>
            <small>{english ? 'Any clothing style' : 'Ai mặc kiểu gì cũng được'}</small>
          </button>
          {onCustom && (
            <button
              type="button"
              className={`${styles.tile} ${styles.customTile}`}
              aria-label={
                customStyle
                  ? `${english ? 'Edit' : 'Sửa'} ${outfitDisplayName(customStyle)}`
                  : english
                    ? 'Create a style'
                    : 'Tạo kiểu mới'
              }
              aria-pressed={Boolean(customStyle)}
              onClick={onCustom}
            >
              <span className={`${styles.iconPhoto} ${styles.customPhoto}`}>
                {customStyle ? (
                  <Pencil className="size-6" aria-hidden="true" />
                ) : (
                  <Plus className="size-6" aria-hidden="true" />
                )}
              </span>
              <strong>
                {customStyle
                  ? outfitDisplayName(customStyle)
                  : english
                    ? 'Create a style'
                    : 'Tạo kiểu mới'}
              </strong>
              <small>
                {customStyle
                  ? english
                    ? 'Click to edit'
                    : 'Bấm để sửa'
                  : english
                    ? 'Name and reference photo'
                    : 'Nhập tên + thêm ảnh'}
              </small>
            </button>
          )}
        </div>
        <div className={styles.feedback}>
          {library.isFetching && (
            <p role="status">
              {english ? 'Finding matching styles…' : 'Đang tìm kiểu trang phục phù hợp…'}
            </p>
          )}
          {!scopeReady && (
            <p>
              {english
                ? 'Choose the itinerary items to see matching styles.'
                : 'Chọn các điểm trong lịch trình để xem gợi ý phù hợp.'}
            </p>
          )}
          {scopeReady && !library.isFetching && !outfits.length && !library.isError && (
            <p>{copy.noSuggestions}</p>
          )}
          {library.isError && (
            <div className="flex flex-wrap items-center gap-2">
              <p>{english ? 'Styles could not be loaded.' : 'Chưa tải được kiểu trang phục.'}</p>
              <Button variant="ghost" size="sm" onClick={() => void library.refetch()}>
                {copy.refresh}
              </Button>
            </div>
          )}
        </div>
        {libraryContext === contextKey && visibleCatalog.length > 0 && (
          <OutfitLibraryDialog
            outfits={visibleCatalog}
            selectedNames={selected}
            repository={repository}
            tripId={tripId}
            version={version}
            onPick={pick}
            onClose={() => setLibraryContext(null)}
          />
        )}
      </div>
    );
  return (
    <div className="grid gap-3 text-sm">
      <Button
        variant="outline"
        size="sm"
        aria-expanded={shown}
        aria-controls={panel}
        className="min-h-10 justify-self-start rounded-xl border-border px-3"
        onClick={() => setShown((value) => !value)}
      >
        <Sparkles className="size-4" aria-hidden="true" />
        {english ? 'Concept suggestions' : 'Gợi ý concept'}
      </Button>
      {shown && (
        <div id={panel} className="grid gap-3">
          <section
            aria-labelledby={heading}
            className="grid gap-2 rounded-2xl border border-border bg-surface-muted/60 p-3"
          >
            <h4 id={heading} className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Sparkles className="size-4" aria-hidden="true" />
              {copy.suggestions}
            </h4>
            <p className="text-xs text-muted-foreground">
              {poll
                ? english
                  ? 'Choose from up to three concepts matching your destinations, then choose the primary colours for the poll.'
                  : 'Chọn trong tối đa ba concept phù hợp với điểm đến, sau đó chọn màu chủ đạo để nhóm bình chọn.'
                : english
                  ? 'Choose from up to three concepts matching your destinations, or enter your own clothing style.'
                  : 'Chọn trong tối đa ba concept phù hợp với điểm đến hoặc tự nhập kiểu dáng của nhóm.'}
            </p>
            <p className="text-xs text-muted-foreground">{copy.outfitImageHint}</p>
            <div aria-label={copy.garment} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {outfits.map(outfitCard)}
            </div>
            <div className="max-w-44">
              <OutfitCard
                name={copy.modes.FREE}
                selected={freeSelected}
                onSelect={() => onPick({ mode: 'FREE' })}
                repository={repository}
                tripId={tripId}
                version={version}
                free
              />
            </div>
            {library.isFetching && (
              <p role="status" className="text-xs text-muted-foreground">
                {english ? 'Loading matching outfits…' : 'Đang tải gợi ý trang phục phù hợp…'}
              </p>
            )}
            {!library.isFetching && !outfits.length && (
              <p className="text-xs text-muted-foreground">{copy.noSuggestions}</p>
            )}
            {library.isError && (
              <Button
                variant="ghost"
                size="sm"
                className="min-h-10 justify-self-start rounded-xl px-3"
                onClick={() => void library.refetch()}
              >
                {copy.refresh}
              </Button>
            )}
          </section>
          {(messages.size > 0 || notices.isFetching || notices.isError) && (
            <section
              aria-labelledby={noticesHeading}
              className="rounded-2xl border border-border bg-surface p-3 text-xs"
            >
              <h4 id={noticesHeading} className="flex items-center gap-2 font-semibold">
                <Info className="size-4 text-muted-foreground" aria-hidden="true" />
                {copy.notices}
              </h4>
              {messages.size > 0 && (
                <ul className="mt-2 grid list-disc gap-1 pl-4 text-muted-foreground">
                  {[...messages].map(([key, message]) => (
                    <li key={key}>{message}</li>
                  ))}
                </ul>
              )}
              {notices.isFetching && (
                <p role="status" className="mt-2 text-muted-foreground">
                  {english ? 'Loading destination guidance…' : 'Đang tải lưu ý theo điểm đến…'}
                </p>
              )}
              {notices.isError && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <p className="text-muted-foreground">
                    {english
                      ? 'Destination guidance could not be loaded.'
                      : 'Chưa tải được lưu ý theo điểm đến.'}
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="min-h-10 rounded-xl px-3"
                    onClick={() => void notices.refetch()}
                  >
                    {copy.refresh}
                  </Button>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
