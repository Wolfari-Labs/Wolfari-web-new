import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, Trash2 } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { formatPlanDay } from '../format';
import { activityDate, dayOrder, localTime } from '../itinerary-model';
import type { Activity, DressCode, DressScope, Plan } from '../plan-repository';
import { isVersionConflict, useSaveDressCode } from '../queries';
import { DressIdeasPicker } from './dress-ideas-picker';
import { DressImage, FilePreview } from './dress-image';

/** What the form opens with: an existing dress code, or a new one with a scope chosen. */
export interface DressDraft {
  dress: DressCode | null;
  scope: DressScope;
  planDate: string;
  activityId: string;
}

const SCOPES: DressScope[] = ['TRIP', 'DAY', 'ACTIVITY'];
const MAX_IMAGE = 2 * 1024 * 1024;
const control =
  'h-11 w-full rounded-md border border-input bg-surface px-3 text-base text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25';

export function DressCodeDialog({
  tripId,
  trip,
  plan,
  dates,
  draft,
  onClose,
}: {
  tripId: string;
  trip: { name: string; start_at: string; timezone: string };
  plan: Plan;
  /** Every trip day. */
  dates: string[];
  /** The dialog is open while there is a draft. */
  draft: DressDraft | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(draft)} onOpenChange={(open) => !open && onClose()}>
      {draft && (
        <DialogContent
          title={t(draft.dress ? 'planTools.dress.editTitle' : 'planTools.dress.addTitle')}
          description={t('planTools.dress.formDescription')}
          className="sm:w-[min(94vw,40rem)]"
        >
          <DressForm
            key={draft.dress?.id ?? 'new'}
            tripId={tripId}
            trip={trip}
            plan={plan}
            dates={dates}
            draft={draft}
            onDone={onClose}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

function DressForm({
  tripId,
  trip,
  plan,
  dates,
  draft,
  onDone,
}: {
  tripId: string;
  trip: { name: string; start_at: string; timezone: string };
  plan: Plan;
  dates: string[];
  draft: DressDraft;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const save = useSaveDressCode(tripId);
  const [scope, setScope] = useState<DressScope>(draft.scope);
  const [planDate, setPlanDate] = useState(draft.planDate || dates[0] || '');
  const [activityId, setActivityId] = useState(draft.activityId);
  const [label, setLabel] = useState(draft.dress?.label ?? '');
  const [description, setDescription] = useState(draft.dress?.description ?? '');
  const [image, setImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const canImage = plan.capabilities.dress_code_images_write === true;
  const hasImage = Boolean(draft.dress?.reference_image_available) && !removeImage;
  const timeZone = trip.timezone;

  // Activities to pick from, grouped by trip day in the order the day shows them.
  const byDay = new Map(dates.map((date) => [date, [] as Activity[]]));
  const loose: Activity[] = [];
  for (const activity of plan.activities) {
    const day = activityDate(activity, timeZone);
    const list = day ? byDay.get(day) : undefined;
    if (list) list.push(activity);
    else loose.push(activity);
  }
  const option = (activity: Activity) => (
    <option key={activity.id} value={activity.id}>
      {activity.starts_at ? `${localTime(activity.starts_at, timeZone)} · ` : ''}
      {activity.title}
    </option>
  );

  const missing =
    !label.trim() || (scope === 'DAY' && !planDate) || (scope === 'ACTIVITY' && !activityId);

  function choose(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type))
      return setImageError(t('planTools.dress.imageType'));
    if (file.size > MAX_IMAGE) return setImageError(t('planTools.dress.imageSize'));
    setImageError(null);
    setImage(file);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (missing) return;
    save.mutate(
      {
        id: draft.dress?.id ?? null,
        dress: {
          scopeType: scope,
          planDate: scope === 'DAY' ? planDate : null,
          activityId: scope === 'ACTIVITY' ? activityId : null,
          label,
          description: description || null,
        },
        image,
        removeImage: removeImage && !image,
      },
      {
        onSuccess: () => {
          toast({
            title: t(draft.dress ? 'planTools.dress.saved' : 'planTools.dress.added', {
              label: label.trim(),
            }),
            tone: 'success',
          });
          onDone();
        },
        onError: (error) => {
          // A version conflict shows its own notice above the page.
          if (isVersionConflict(error)) onDone();
          else toast({ title: t(errorMessageKey(error)), tone: 'error' });
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4">
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold text-foreground">
          {t('planTools.dress.scope')}
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {SCOPES.map((value) => (
            <label
              key={value}
              className={cn(
                'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/25',
                scope === value
                  ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                  : 'border-border bg-surface text-muted-foreground hover:bg-surface-muted',
              )}
            >
              <input
                type="radio"
                name={`${id}-scope`}
                value={value}
                checked={scope === value}
                onChange={() => setScope(value)}
                className="sr-only"
              />
              {t(`planTools.dress.scopes.${value}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {scope === 'DAY' && (
        <Field label={t('planTools.dress.day')}>
          {(controlProps) => (
            <select
              {...controlProps}
              value={planDate}
              onChange={(event) => setPlanDate(event.target.value)}
              className={control}
            >
              {dates.map((date, index) => (
                <option key={date} value={date}>
                  {t('tripMap.dayNumber', { number: index + 1 })} ·{' '}
                  {formatPlanDay(date, i18n.language)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {scope === 'ACTIVITY' && (
        <Field
          label={t('planTools.dress.activity')}
          error={touched && !activityId ? t('planTools.dress.activityRequired') : undefined}
        >
          {(controlProps) => (
            <select
              {...controlProps}
              value={activityId}
              onChange={(event) => setActivityId(event.target.value)}
              className={control}
            >
              <option value="">{t('planTools.dress.pickActivity')}</option>
              {dates.map((date, index) => {
                const list = dayOrder(byDay.get(date) ?? []);
                return list.length ? (
                  <optgroup
                    key={date}
                    label={`${t('tripMap.dayNumber', { number: index + 1 })} · ${formatPlanDay(date, i18n.language)}`}
                  >
                    {list.map(option)}
                  </optgroup>
                ) : null;
              })}
              {loose.length > 0 && (
                <optgroup label={t('itinerary.days.unscheduled')}>{loose.map(option)}</optgroup>
              )}
            </select>
          )}
        </Field>
      )}
      <DressIdeasPicker
        trip={trip}
        plan={plan}
        scope={scope}
        planDate={planDate}
        activityId={activityId}
        onPick={(idea) => {
          setLabel(idea.label);
          setDescription(idea.description);
        }}
      />
      <Field
        label={t('planTools.dress.labelField')}
        error={touched && !label.trim() ? t('planTools.dress.labelRequired') : undefined}
      >
        {(controlProps) => (
          <Input
            {...controlProps}
            value={label}
            maxLength={100}
            placeholder={t('planTools.dress.labelPlaceholder')}
            onChange={(event) => setLabel(event.target.value)}
          />
        )}
      </Field>
      <Field label={t('planTools.dress.descriptionField')}>
        {(controlProps) => (
          <Textarea
            {...controlProps}
            value={description}
            maxLength={10000}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
          />
        )}
      </Field>
      {canImage && (
        <div className="grid grid-cols-1 gap-2">
          <span className="text-sm font-semibold text-foreground">
            {t('planTools.dress.image')}
          </span>
          {image ? (
            <FilePreview
              file={image}
              alt={t('planTools.dress.newImage')}
              className="h-40 w-full rounded-xl border border-border object-cover"
            />
          ) : (
            hasImage &&
            draft.dress && (
              <DressImage tripId={tripId} dressCode={draft.dress} className="max-w-full" />
            )
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-input bg-surface px-3.5 text-sm font-semibold text-foreground hover:bg-surface-muted has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/25">
              <ImagePlus className="size-4" aria-hidden="true" />
              {image || hasImage
                ? t('planTools.dress.replaceImage')
                : t('planTools.dress.addImage')}
              <input
                type="file"
                accept="image/jpeg,image/png"
                className="sr-only"
                onChange={(event) => {
                  choose(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </label>
            {(image || hasImage) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setImage(null);
                  setRemoveImage(Boolean(draft.dress?.reference_image_available));
                }}
              >
                <Trash2 aria-hidden="true" />
                {t('planTools.dress.removeImage')}
              </Button>
            )}
          </div>
          <p
            className={cn(
              'text-xs',
              imageError ? 'font-medium text-danger' : 'text-muted-foreground',
            )}
          >
            {imageError ?? t('planTools.dress.imageHint')}
          </p>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t(draft.dress ? 'planTools.dress.save' : 'planTools.dress.add')}
        </Button>
      </div>
    </form>
  );
}
