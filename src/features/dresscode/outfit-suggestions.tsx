import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info, Shirt, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDresscodeCopy } from './dresscode-copy';
import type { DresscodeRepository, Scope } from './dresscode-types';

type OutfitIdea = { name: string; accepted_variants?: string[]; media_ids?: string[] };

/** User-chosen form templates; these never assert suitability for a particular destination. */
const QUICK_OUTFITS = [
  { name: 'Áo dài', accepted_variants: ['Áo dài nam', 'Áo dài nữ', 'Áo dài trung tính'] },
  { name: 'Áo nhóm', accepted_variants: ['Áo thun nhóm', 'Áo polo nhóm'] },
  { name: 'Sơ mi', accepted_variants: ['Sơ mi dài tay', 'Sơ mi ngắn tay'] },
  {
    name: 'Trang phục kín đáo',
    accepted_variants: ['Áo che vai và quần dài', 'Áo che vai và váy qua gối'],
  },
  { name: 'Đồ thể thao', accepted_variants: ['Áo và quần thể thao'] },
  {
    name: 'Trang phục dạo phố',
    accepted_variants: ['Áo thun và quần dài', 'Sơ mi và quần dài', 'Váy dạo phố'],
  },
] satisfies OutfitIdea[];
const ENGLISH_OUTFITS = [
  'Áo dài',
  'Group shirts',
  'Shirts',
  'Modest clothing',
  'Sportswear',
  'Everyday outfits',
];
const folded = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase('vi');

export function OutfitSuggestions({
  repository,
  tripId,
  scope,
  onPick,
  selectedNames = [],
  poll = false,
}: {
  repository: DresscodeRepository;
  tripId: string;
  scope: Scope;
  onPick: (idea: OutfitIdea) => void;
  selectedNames?: readonly string[];
  poll?: boolean;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const heading = useId();
  const panel = useId();
  const [shown, setShown] = useState(false);
  const noticesHeading = useId();
  const scopeKey = JSON.stringify(scope);
  const scopeReady =
    (scope.scope_type === 'ACTIVITY' ||
      scope.selection_mode !== 'SELECTED' ||
      scope.activity_ids.length > 0) &&
    (scope.scope_type !== 'SESSION' || Boolean(scope.session)) &&
    (scope.scope_type === 'TRIP' || scope.scope_type === 'ACTIVITY'
      ? Boolean(scope.scope_type === 'TRIP' || scope.target_id)
      : Boolean(scope.plan_date));
  const library = useQuery({
    queryKey: ['dresscode-library', tripId],
    queryFn: ({ signal }) => {
      if (!repository.library) throw new Error('Dresscode library unavailable');
      return repository.library(tripId, signal);
    },
    enabled: shown && Boolean(repository.library),
    staleTime: 60_000,
    retry: false,
  });
  const notices = useQuery({
    queryKey: ['dresscode-notices', tripId, scopeKey],
    queryFn: ({ signal }) => {
      if (!repository.notices) throw new Error('Dresscode guidance unavailable');
      return repository.notices(tripId, scope, signal);
    },
    enabled: shown && Boolean(repository.notices) && scopeReady,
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
  const outfits = library.data?.outfits ?? [];
  const libraryNames = new Set(outfits.map((outfit) => folded(outfit.name)));
  const pick = (idea: OutfitIdea) => {
    onPick({
      name: idea.name,
      ...(idea.accepted_variants ? { accepted_variants: [...idea.accepted_variants] } : {}),
      ...(idea.media_ids ? { media_ids: [...idea.media_ids] } : {}),
    });
  };
  const outfitButton = (key: string, idea: OutfitIdea, label = idea.name) => (
    <Button
      key={key}
      variant={selected.has(folded(idea.name)) ? 'secondary' : 'outline'}
      size="sm"
      aria-pressed={selected.has(folded(idea.name))}
      className="h-auto min-h-10 justify-start rounded-xl border-border px-3 py-2.5 text-left text-sm whitespace-normal aria-pressed:border-primary/30"
      onClick={() => pick(idea)}
    >
      <Shirt className="size-4 text-muted-foreground" aria-hidden="true" />
      <span>{label}</span>
    </Button>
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
        {english ? 'Outfit suggestions' : 'Gợi ý trang phục'}
      </Button>
      {shown && (
        <div id={panel} className="grid gap-3">
          <section
            aria-labelledby={heading}
            className="grid gap-2 rounded-2xl border border-border bg-surface-muted/60 p-3"
          >
            <h4 id={heading} className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Sparkles className="size-4" aria-hidden="true" />
              {english ? 'Quick outfit choices' : 'Chọn nhanh trang phục'}
            </h4>
            <p className="text-xs text-muted-foreground">
              {poll
                ? english
                  ? 'Choose templates or enter outfits for the group to vote on. The confirmed outfit is required.'
                  : 'Chọn mẫu hoặc nhập kiểu trang phục để cả nhóm bình chọn. Trang phục được chốt sẽ áp dụng bắt buộc.'
                : english
                  ? 'Choose a template or enter your own outfit, then select how it applies.'
                  : 'Chọn mẫu hoặc nhập kiểu trang phục, rồi chọn mức áp dụng.'}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {QUICK_OUTFITS.map((idea, index) =>
                libraryNames.has(folded(idea.name))
                  ? null
                  : outfitButton(
                      `quick-${index}`,
                      idea,
                      english ? ENGLISH_OUTFITS[index] : idea.name,
                    ),
              )}
            </div>
            {outfits.length > 0 && (
              <section aria-label={copy.suggestions} className="grid gap-2">
                <h5 className="text-xs font-semibold text-muted-foreground">
                  {english ? 'From the outfit library' : 'Từ thư viện trang phục'}
                </h5>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {outfits.map((outfit) => outfitButton(outfit.id, outfit))}
                </div>
              </section>
            )}
            {library.isFetching && (
              <p role="status" className="text-xs text-muted-foreground">
                {english ? 'Loading the outfit library…' : 'Đang tải thư viện trang phục…'}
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
                  {english ? 'Loading activity guidance…' : 'Đang tải lưu ý theo hoạt động…'}
                </p>
              )}
              {notices.isError && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <p className="text-muted-foreground">
                    {english
                      ? 'Activity guidance could not be loaded.'
                      : 'Chưa tải được lưu ý theo hoạt động.'}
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
