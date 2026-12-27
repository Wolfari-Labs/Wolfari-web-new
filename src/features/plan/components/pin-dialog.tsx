import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Crosshair } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import type { Coordinate } from '../plan-repository';
import { formatDegrees, inVietnam, parseDegrees, splitPair } from '../pin-model';
import { isVersionConflict, useSavePin } from '../queries';

/** What the pin form starts from: a new pin (`id` null) or a place already in the trip. */
export interface PinDraft {
  id: string | null;
  name: string;
  address: string;
  latitude: string;
  longitude: string;
}

/**
 * Name, address and coordinates of a place pinned by hand. Coordinates come from a click on the
 * map, the map's centre, or typing (a "lat, lng" pair pasted into either field is split).
 */
export function PinDialog({
  tripId,
  draft,
  center,
  onAdded,
  onClose,
}: {
  tripId: string;
  /** The dialog is open while there is a draft. */
  draft: PinDraft | null;
  /** The map's centre, offered as the pin's position. */
  center: Coordinate | null;
  /** A new pin is saved and in the Plan; called before the dialog closes. */
  onAdded?: (locationId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(draft)} onOpenChange={(open) => !open && onClose()}>
      {draft && (
        <DialogContent
          title={t(draft.id ? 'planTools.pin.editTitle' : 'planTools.pin.addTitle')}
          description={t('planTools.pin.description')}
        >
          <PinForm
            key={draft.id ?? `${draft.latitude},${draft.longitude}`}
            tripId={tripId}
            draft={draft}
            center={center}
            onAdded={onAdded}
            onDone={onClose}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

function PinForm({
  tripId,
  draft,
  center,
  onAdded,
  onDone,
}: {
  tripId: string;
  draft: PinDraft;
  center: Coordinate | null;
  onAdded?: (locationId: string) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const save = useSavePin(tripId);
  const [name, setName] = useState(draft.name);
  const [address, setAddress] = useState(draft.address);
  const [latitude, setLatitude] = useState(draft.latitude);
  const [longitude, setLongitude] = useState(draft.longitude);
  const [touched, setTouched] = useState(false);
  const lat = parseDegrees(latitude, 90);
  const lng = parseDegrees(longitude, 180);
  const point = lat !== null && lng !== null ? { latitude: lat, longitude: lng } : null;

  function typed(value: string, set: (value: string) => void) {
    const pair = splitPair(value);
    if (!pair) return set(value);
    setLatitude(pair[0]);
    setLongitude(pair[1]);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!name.trim() || !point) return;
    save.mutate(
      {
        id: draft.id,
        pin: {
          name,
          address: address || null,
          latitude: formatDegrees(point.latitude),
          longitude: formatDegrees(point.longitude),
        },
      },
      {
        onSuccess: (saved) => {
          toast({
            title: t(draft.id ? 'planTools.pin.saved' : 'planTools.pin.added', {
              name: name.trim(),
            }),
            tone: 'success',
          });
          if (!draft.id) onAdded?.(saved.id);
          onDone();
        },
        onError: (error) => {
          // A version conflict shows its own notice above the plan.
          if (isVersionConflict(error)) onDone();
          else toast({ title: t(errorMessageKey(error)), tone: 'error' });
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <Field
        label={t('planTools.pin.name')}
        error={touched && !name.trim() ? t('planTools.pin.nameRequired') : undefined}
      >
        {(control) => (
          <Input
            {...control}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens to fill this in
            autoFocus
            value={name}
            maxLength={200}
            placeholder={t('planTools.pin.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <Field label={t('planTools.pin.address')}>
        {(control) => (
          <Textarea
            {...control}
            value={address}
            maxLength={500}
            rows={2}
            className="min-h-16"
            onChange={(event) => setAddress(event.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={t('planTools.pin.latitude')}
          error={touched && lat === null ? t('planTools.pin.latitudeInvalid') : undefined}
        >
          {(control) => (
            <Input
              {...control}
              value={latitude}
              inputMode="decimal"
              placeholder="16.0544"
              onChange={(event) => typed(event.target.value, setLatitude)}
            />
          )}
        </Field>
        <Field
          label={t('planTools.pin.longitude')}
          error={touched && lng === null ? t('planTools.pin.longitudeInvalid') : undefined}
        >
          {(control) => (
            <Input
              {...control}
              value={longitude}
              inputMode="decimal"
              placeholder="108.2478"
              onChange={(event) => typed(event.target.value, setLongitude)}
            />
          )}
        </Field>
      </div>
      <div className="-mt-1 grid gap-2 text-sm text-muted-foreground">
        <p>{t('planTools.pin.coordinatesHint')}</p>
        {center && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() => {
              setLatitude(formatDegrees(center.latitude));
              setLongitude(formatDegrees(center.longitude));
            }}
          >
            <Crosshair aria-hidden="true" />
            {t('planTools.pin.useCenter')}
          </Button>
        )}
        {point && !inVietnam(point) && (
          <p role="status" className="rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning">
            {t('planTools.pin.outsideVietnam')}
          </p>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t(draft.id ? 'planTools.pin.save' : 'planTools.pin.add')}
        </Button>
      </div>
    </form>
  );
}
