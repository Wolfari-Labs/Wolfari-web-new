import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import type { Membership } from '@/features/trips/trips-repository';
import { crewError, type EditRights } from '../crew-model';
import type { EditPolicy } from '../crew-repository';
import { useCrewWrite } from '../queries';

const POLICIES: EditPolicy[] = ['ALL_MEMBERS', 'SELECTED_MEMBERS', 'OWNER_ONLY'];

/**
 * Who may edit the plan. The page holds the choice being made, so the marks beside the names show
 * what it would mean before it is saved.
 */
export function EditPolicyCard({
  tripId,
  members,
  saved,
  draft,
  onDraft,
}: {
  tripId: string;
  members: Membership[];
  saved: EditRights;
  draft: EditRights | null;
  onDraft: (rights: EditRights | null) => void;
}) {
  const { t } = useTranslation();
  const save = useCrewWrite(tripId, (repo, revision, input: EditRights) =>
    repo.setPolicy(tripId, revision, input.policy, input.editors),
  );
  const current = draft ?? saved;
  const changed =
    current.policy !== saved.policy ||
    (current.policy === 'SELECTED_MEMBERS' &&
      [...current.editors].sort().join() !== [...saved.editors].sort().join());
  const others = members.filter((member) => member.role !== 'OWNER');

  return (
    <section className="rounded-[24px] border border-border bg-surface px-3 pt-5 pb-4">
      <fieldset disabled={save.isPending} aria-describedby="edit-policy-hint">
        <legend className="float-left w-full px-2 pb-2 text-lg font-bold text-ink">
          {t('crew.policy.title')}
        </legend>
        <div className="relative isolate clear-both grid">
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 -z-10 h-11 rounded-[14px] bg-primary-soft transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
            style={{ transform: `translateY(${POLICIES.indexOf(current.policy) * 100}%)` }}
          />
          {POLICIES.map((policy) => (
            <label
              key={policy}
              className="flex h-11 cursor-pointer items-center gap-3 rounded-[14px] px-3 text-[15px] font-medium text-ink has-checked:font-semibold has-focus-visible:ring-3 has-focus-visible:ring-ring/25"
            >
              <input
                type="radio"
                name="edit-policy"
                value={policy}
                checked={current.policy === policy}
                onChange={() => onDraft({ ...current, policy })}
                className="size-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-input bg-surface transition-[border-width] duration-200 outline-none checked:border-[6px] checked:border-primary motion-reduce:transition-none"
              />
              {t(`crew.policy.${policy}.label`)}
            </label>
          ))}
        </div>
        {current.policy === 'SELECTED_MEMBERS' && (
          <fieldset className="mt-2 grid animate-fade-in px-2 motion-reduce:animate-none">
            <legend className="sr-only">{t('crew.policy.pick')}</legend>
            {others.length === 0 && (
              <p className="px-1 py-1 text-[13px] text-muted-foreground">
                {t('crew.policy.nobody')}
              </p>
            )}
            {others.map((member) => (
              <label
                key={member.id}
                className="flex min-h-10 cursor-pointer items-center gap-3 rounded-[12px] px-1.5 text-[15px] hover:bg-surface-muted"
              >
                <input
                  type="checkbox"
                  checked={current.editors.includes(member.id)}
                  onChange={(event) =>
                    onDraft({
                      ...current,
                      editors: event.target.checked
                        ? [...current.editors, member.id]
                        : current.editors.filter((id) => id !== member.id),
                    })
                  }
                  className="size-4.5 accent-primary"
                />
                {member.display_name ?? member.user_id.slice(0, 8)}
              </label>
            ))}
          </fieldset>
        )}
      </fieldset>
      <p id="edit-policy-hint" className="px-2 pt-2 text-[13px] text-muted-foreground">
        {t(`crew.policy.${current.policy}.hint`)} {t('crew.policy.hint')}
      </p>
      {changed && (
        <div className="mt-3 flex animate-fade-in justify-end gap-2 px-2 motion-reduce:animate-none">
          <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => onDraft(null)}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            loading={save.isPending}
            onClick={() =>
              save.mutate(current, {
                onSuccess: () => {
                  onDraft(null);
                  toast({ title: t('crew.policy.saved'), tone: 'success' });
                },
                onError: (failure) => toast({ title: t(crewError(failure)), tone: 'error' }),
              })
            }
          >
            {t('common.save')}
          </Button>
        </div>
      )}
    </section>
  );
}
