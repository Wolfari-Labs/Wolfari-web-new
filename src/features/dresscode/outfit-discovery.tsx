import { Link, useNavigate } from 'react-router';
import { useDresscodeCopy } from './dresscode-copy';
import { OutfitCard } from './outfit-card';
import { useOutfitLibrary } from './outfit-context-model';
import type { DresscodeRepository, Workflow } from './dresscode-types';

/** Discovery stays at one itinerary occurrence; it never becomes a trip-level recommendation. */
export function OutfitDiscovery({
  state,
  activityId,
  repository,
}: {
  state: Workflow;
  activityId: string;
  repository: DresscodeRepository;
}) {
  const { language } = useDresscodeCopy();
  const english = language === 'en';
  const navigate = useNavigate();
  const scope = {
    scope_type: 'ACTIVITY' as const,
    target_id: activityId,
    selection_mode: 'ALL' as const,
    activity_ids: [],
  };
  const { library } = useOutfitLibrary(repository, state.trip_id, scope, state.plan_version, true);
  const outfits = (library.data?.discovery_outfits ?? []).slice(0, 3);
  const ownProposal = state.proposals.find(
    (proposal) =>
      proposal.scope_type === 'ACTIVITY' &&
      proposal.target_id === activityId &&
      (['DRAFT', 'VOTING', 'CLOSED'].includes(proposal.status) ||
        state.decisions.some(
          (decision) => decision.active && decision.proposal_id === proposal.id,
        )),
  );
  const destination = `/app/trips/${encodeURIComponent(state.trip_id)}/dress-code`;
  return (
    <section
      className="grid gap-3 rounded-xl border border-border p-3"
      aria-label={english ? 'Discover concepts at this stop' : 'Khám phá trang phục tại đây'}
    >
      <h4 className="text-sm font-semibold">
        {english ? 'Discover concepts at this stop' : 'Khám phá trang phục tại đây'}
      </h4>
      <p className="text-xs text-muted-foreground">
        {english
          ? 'Up to three concepts for this visit. This does not change the group’s confirmed dresscode.'
          : 'Tối đa 3 concept cho lượt ghé này. Gợi ý chưa làm thay đổi trang phục đã chốt của nhóm.'}
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {outfits.map((outfit) => (
          <div key={outfit.id} className="grid content-start gap-2">
            <OutfitCard
              name={outfit.name}
              selected={false}
              onSelect={() =>
                navigate(destination, {
                  state: ownProposal
                    ? undefined
                    : { dresscodeDiscovery: { activity_id: activityId, outfit } },
                })
              }
              repository={repository}
              tripId={state.trip_id}
              version={state.plan_version}
              referenceImage={outfit.reference_image}
              disabled={!state.permissions.can_edit}
              className="disabled:cursor-default disabled:opacity-100"
            />
            <p className="text-xs font-semibold text-primary">
              {english ? 'For part of this visit' : 'Gợi ý mặc một phần tại điểm'}
            </p>
            {outfit.reason && <p className="text-xs text-muted-foreground">{outfit.reason}</p>}
            {outfit.suggested_wear_duration_minutes != null && (
              <p className="text-xs text-muted-foreground">
                {english
                  ? `Suggested duration: ${outfit.suggested_wear_duration_minutes} minutes; choose when to wear it yourself.`
                  : `Tham khảo ${outfit.suggested_wear_duration_minutes} phút; bạn tự chọn lúc mặc trong lượt ghé.`}
              </p>
            )}
            {outfit.provisional && (
              <p className="text-xs text-muted-foreground">
                {english
                  ? 'Visit duration has not been confirmed.'
                  : 'Chưa đủ dữ liệu để đề xuất thời lượng mặc.'}
              </p>
            )}
            {outfit.review_required && (
              <p className="text-xs text-warning">
                {english
                  ? 'Check the destination clothing rules.'
                  : 'Cần kiểm tra quy định trang phục tại nơi ghé.'}
              </p>
            )}
            {outfit.warnings?.map((warning) => (
              <p key={warning} className="text-xs text-muted-foreground">
                {warning}
              </p>
            ))}
            {state.permissions.can_edit && (
              <Link
                to={destination}
                state={
                  ownProposal
                    ? undefined
                    : { dresscodeDiscovery: { activity_id: activityId, outfit } }
                }
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border px-3 py-2 text-center text-xs font-semibold focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
              >
                {ownProposal
                  ? english
                    ? 'View dresscode'
                    : 'Xem trang phục'
                  : english
                    ? 'Create a dresscode for this stop'
                    : 'Tạo trang phục riêng'}
              </Link>
            )}
          </div>
        ))}
      </div>
      {library.isFetching && (
        <p role="status" className="text-xs text-muted-foreground">
          {english ? 'Loading concepts…' : 'Đang tải concept…'}
        </p>
      )}
      {!library.isFetching && !outfits.length && (
        <p className="text-xs text-muted-foreground">
          {english
            ? 'No special concepts are available with the current visit details.'
            : 'Chưa có concept đặc biệt phù hợp với thông tin lượt ghé hiện tại.'}
        </p>
      )}
      {library.isError && (
        <button
          type="button"
          onClick={() => void library.refetch()}
          className="min-h-10 justify-self-start text-sm underline"
        >
          {english ? 'Retry' : 'Thử lại'}
        </button>
      )}
    </section>
  );
}
