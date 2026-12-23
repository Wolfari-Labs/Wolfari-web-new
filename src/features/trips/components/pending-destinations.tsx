import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isSelectedPlace, type PlaceResult } from '@/features/plan/plan-repository';
import { usePlan, useSelectPlace } from '@/features/plan/queries';
import { PlanConflictNotice } from '@/features/plan/components/plan-conflict-notice';
import { pendingDestinations, rememberDestinations } from '../pending-destinations';
import type { Trip } from '../trips-repository';

function ChoosePlace({
  trip,
  name,
  onDone,
  onSaving,
}: {
  trip: Trip;
  name: string;
  onDone: () => void;
  onSaving: (saving: boolean) => void;
}) {
  const { t } = useTranslation();
  const { plan } = useRepositories();
  const current = usePlan(trip.id);
  const add = useSelectPlace(trip.id);
  const saving = useRef(false);
  const [text, setText] = useState(name);
  const [term, setTerm] = useState(name.trim());
  const enabled = term.length >= 2 && text.trim() === term;
  const found = useQuery({
    queryKey: ['trip-destination', trip.current_membership.user_id, trip.id, term],
    queryFn: ({ signal }) => plan.searchPlacePage(trip.id, { q: term, nationwide: true }, signal),
    enabled,
    retry: false,
    gcTime: 0,
  });
  const failed =
    found.isError ||
    found.data?.meta.status === 'ERROR' ||
    found.data?.meta.stale ||
    (found.data?.meta.scope && found.data.meta.scope !== 'nationwide');
  const canSave =
    current.data?.permissions.can_edit &&
    current.data.capabilities.locations_write &&
    !current.isError;
  function search(event: FormEvent) {
    event.preventDefault();
    if (text.trim().length < 2 || saving.current) return;
    if (term === text.trim()) void found.refetch();
    else setTerm(text.trim());
  }
  async function save(place: PlaceResult) {
    if (
      !enabled ||
      failed ||
      !canSave ||
      found.isFetching ||
      saving.current ||
      found.data?.meta.status !== 'SUCCESS' ||
      !found.data.items.includes(place)
    )
      return;
    if (isSelectedPlace(current.data?.selected_locations ?? [], place)) return onDone();
    saving.current = true;
    onSaving(true);
    try {
      await add.mutateAsync(place.selection_token);
      toast({ title: t('planSafety.savedDestination', { name: place.name }), tone: 'success' });
      onDone();
    } catch {
      // Leave the name and query in place. The mutation exposes the error below.
    } finally {
      saving.current = false;
      onSaving(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-2 rounded-xl bg-surface p-3">
      <form className="flex min-w-0 gap-2" onSubmit={search}>
        <Input
          aria-label={t('planSafety.refine', { name })}
          value={text}
          maxLength={120}
          disabled={add.isPending}
          onChange={(event) => {
            setText(event.target.value);
            add.reset();
          }}
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          loading={found.isFetching && enabled}
          disabled={text.trim().length < 2 || add.isPending}
        >
          {t('planSafety.search')}
        </Button>
      </form>
      {add.isError && (
        <p role="alert" className="text-danger">
          {t(errorMessageKey(add.error))}
        </p>
      )}
      {enabled &&
        !found.isFetching &&
        (failed ? (
          <p role="alert">{t('planSafety.searchFailed')}</p>
        ) : found.data?.meta.status === 'NO_RESULT' || !found.data?.items.length ? (
          <p role="status">{t('planSafety.noResult', { name: term })}</p>
        ) : (
          <ul className="grid max-h-72 gap-2 overflow-y-auto">
            {found.data.items.map((place) => {
              const selected = isSelectedPlace(current.data?.selected_locations ?? [], place);
              return (
                <li
                  key={`${place.provider}:${place.id}`}
                  className="grid gap-2 border-t border-border pt-2 sm:grid-cols-[1fr_auto] sm:items-center"
                >
                  <span className="grid min-w-0 gap-0.5 break-words">
                    <strong>{place.name}</strong>
                    <span>
                      {[
                        place.category_label,
                        place.province_name || t('planSafety.unknownProvince'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {place.address && <span>{place.address}</span>}
                    <small className="text-muted-foreground">
                      {place.coordinates.latitude.toFixed(5)},{' '}
                      {place.coordinates.longitude.toFixed(5)} · {place.attribution}
                    </small>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canSave || add.isPending}
                    aria-label={t(selected ? 'planSafety.already' : 'planSafety.pick', {
                      name: place.name,
                      address: place.address || place.province_name || '',
                    })}
                    onClick={() => void save(place)}
                  >
                    {t(selected ? 'planSafety.useSaved' : 'planSafety.add')}
                  </Button>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
}

/** A trip exists before its scoped search tokens can be issued. Resolving a name
 * here never repeats trip creation, the cover upload or an invitation. */
export function PendingDestinations({ trip, initial }: { trip: Trip; initial?: string[] }) {
  const { t } = useTranslation();
  const { trips } = useRepositories();
  const client = useQueryClient();
  const queryKey = ['destination-draft', trip.current_membership.user_id, trip.id];
  const draft = useQuery({
    queryKey,
    queryFn: ({ signal }) => trips.destinationDraft(trip.id, signal),
    enabled: !trip.archived_at,
    retry: false,
  });
  const [fallback, setFallback] = useState(() => pendingDestinations(trip, initial));
  const names = draft.data?.version ? draft.data.names : fallback;
  const update = useMutation({
    mutationFn: ({ version, names }: { version: number; names: string[] }) =>
      trips.saveDestinationDraft(trip.id, version, names),
    onSuccess: (updated) => {
      client.setQueryData(queryKey, updated);
      rememberDestinations(trip, updated.names);
      setFallback(updated.names);
      setActive(null);
    },
    onError: () => {
      toast({ title: t('planSafety.draftFailed'), tone: 'error' });
      void draft.refetch();
    },
  });
  const [active, setActive] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (!names.length || trip.archived_at) return null;
  const busy = saving || update.isPending || !draft.data || draft.isError;
  function finish(name: string) {
    if (!draft.data || update.isPending) return;
    update.mutate({ version: draft.data.version, names: names.filter((item) => item !== name) });
  }
  return (
    <section
      aria-label={t('planSafety.pending')}
      className="grid min-w-0 gap-2 rounded-2xl border border-border bg-surface-muted p-3 text-sm"
    >
      <PlanConflictNotice tripId={trip.id} />
      <h3 className="font-bold">{t('planSafety.pending')}</h3>
      <p className="text-muted-foreground">{t('planSafety.destinationHint')}</p>
      {draft.isError && (
        <Button size="sm" variant="outline" onClick={() => void draft.refetch()}>
          {t('common.retry')}
        </Button>
      )}
      {trip.permissions.can_edit_plan === false && names.length > 1 && (
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            if (draft.data && !busy) update.mutate({ version: draft.data.version, names: [] });
          }}
        >
          {t('planSafety.clearDraft')}
        </Button>
      )}
      {names.map((name) => (
        <div key={name} className="grid min-w-0 gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 font-medium break-words">{name}</span>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || trip.permissions.can_edit_plan === false}
              aria-expanded={active === name}
              aria-label={t('planSafety.findDestination', { name })}
              onClick={() => setActive(active === name ? null : name)}
            >
              {t(active === name ? 'common.close' : 'planSafety.choose')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || (trip.permissions.can_edit_plan === false && names.length > 1)}
              onClick={() => finish(name)}
              aria-label={t('planSafety.skipName', { name })}
            >
              {t('planSafety.skip')}
            </Button>
          </div>
          {active === name &&
            !update.isPending &&
            !draft.isError &&
            trip.permissions.can_edit_plan !== false && (
              <ChoosePlace
                trip={trip}
                name={name}
                onSaving={setSaving}
                onDone={() => finish(name)}
              />
            )}
        </div>
      ))}
    </section>
  );
}
