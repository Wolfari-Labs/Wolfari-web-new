import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { useDresscodeCopy } from './dresscode-copy';
import { combinedOptions, normalizeHex, outfitDisplayName } from './dresscode-model';
import { dresscodeDomainError } from './dresscode-errors';
import { ColorSuggestions } from './color-suggestions';
import { OutfitSuggestions } from './outfit-suggestions';
import { OutfitThumbnail } from './outfit-thumbnail';
import { MediaPicker } from './reference-media';
import type {
  Command,
  DraftOptionInput,
  DresscodeRepository,
  OutfitReferenceImage,
  Proposal,
  Workflow,
} from './dresscode-types';

/** A contribution is saved atomically, so a half outfit never enters the poll. */
export function CombinationProposalDialog({
  proposal,
  state,
  repository,
  busy,
  canDismiss = !busy,
  onSend,
  onClose,
}: {
  proposal: Proposal;
  state: Workflow;
  repository: DresscodeRepository;
  busy: boolean;
  canDismiss?: boolean;
  onSend: (command: Command) => Promise<void>;
  onClose: () => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const [garment, setGarment] = useState<DraftOptionInput | null>(null);
  const [referenceImage, setReferenceImage] = useState<OutfitReferenceImage | null>(null);
  const [custom, setCustom] = useState(false);
  const [color, setColor] = useState<DraftOptionInput | null>(null);
  const [customColor, setCustomColor] = useState(false);
  const [colorName, setColorName] = useState('');
  const [hex, setHex] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const working = busy || uploading || sending;
  const title = english ? 'Add a Dresscode option' : 'Thêm phương án trang phục';
  const choices = combinedOptions(proposal.questions);
  const scope = {
    scope_type: proposal.scope_type,
    target_id: proposal.target_id,
    plan_date: proposal.plan_date,
    session: proposal.session,
    selection_mode: proposal.selection_mode,
    activity_ids: proposal.activity_ids,
  };
  const normalizedHex = normalizeHex(hex);
  const actualColor =
    customColor && normalizedHex
      ? {
          label: colorName.trim() || normalizedHex,
          value: {
            mode: 'FIXED' as const,
            primary_color: {
              name_vi: colorName.trim() || normalizedHex,
              hex: normalizedHex,
            },
          },
        }
      : customColor
        ? null
        : color;
  const validGarment =
    garment &&
    (garment.value.mode === 'FREE' ||
      (garment.value.mode === 'REQUIRED' && Boolean(garment.value.name.trim())));
  const chosenName =
    garment && 'name' in garment.value ? outfitDisplayName(garment.value.name) : copy.modes.FREE;

  const ruleKey = (value: DraftOptionInput['value']) =>
    value.mode === 'FIXED'
      ? `color:${normalizeHex(value.primary_color.hex)}`
      : 'name' in value
        ? `garment:${value.name.normalize('NFKC').trim().toLocaleLowerCase('vi')}`
        : value.mode;

  async function send() {
    if (working || submitting.current) return;
    if (!validGarment || !garment || !actualColor) return setError(copy.invalid);
    if (choices.length >= 10)
      return setError(
        english
          ? 'A poll can contain at most 10 complete options.'
          : 'Bình chọn có tối đa 10 phương án hoàn chỉnh.',
      );
    if (
      choices.some(
        (pair) =>
          ruleKey(pair.color.value) === ruleKey(actualColor.value) &&
          ruleKey(pair.garment.value) === ruleKey(garment.value),
      )
    )
      return setError(
        english
          ? 'This complete option is already in the poll.'
          : 'Phương án này đã có trong bình chọn.',
      );
    if ((garment.media_ids?.length ?? 0) > 1) return setError(copy.singleConceptImage);
    setError('');
    submitting.current = true;
    setSending(true);
    const trimmedGarment: DraftOptionInput =
      garment.value.mode === 'REQUIRED'
        ? {
            ...garment,
            label: garment.value.name.trim(),
            value: { ...garment.value, name: garment.value.name.trim() },
          }
        : garment;
    try {
      await onSend({
        kind: 'add-combination',
        proposal_id: proposal.id,
        color: actualColor,
        garment: trimmedGarment,
      });
      onClose();
    } catch (failure) {
      setError(dresscodeDomainError(failure, copy) ?? copy.error);
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && canDismiss && !working && !submitting.current) onClose();
      }}
    >
      <DialogContent
        title={title}
        description={
          english
            ? 'Choose one clothing style and one colour for this complete option.'
            : 'Chọn một kiểu trang phục cùng một màu cho phương án hoàn chỉnh.'
        }
        closeDisabled={working || !canDismiss}
        className="p-4 sm:w-[min(94vw,46rem)] sm:rounded-[20px] sm:p-5"
      >
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <fieldset disabled={working} className="grid min-w-0 gap-4">
            <section className="grid min-w-0 gap-3 rounded-2xl border border-border p-3">
              <h3 className="text-sm font-semibold">{copy.garment}</h3>
              <OutfitSuggestions
                variant="editor"
                repository={repository}
                tripId={state.trip_id}
                scope={scope}
                activities={state.activities}
                version={state.plan_version}
                selectedNames={garment && 'name' in garment.value ? [garment.value.name] : []}
                freeSelected={garment?.value.mode === 'FREE'}
                onCustom={() => {
                  setCustom(true);
                  setReferenceImage(null);
                  setGarment({ label: '', value: { mode: 'REQUIRED', name: '' }, media_ids: [] });
                }}
                onPick={(idea) => {
                  setCustom(false);
                  if ('mode' in idea) {
                    setReferenceImage(null);
                    setGarment({ label: copy.modes.FREE, value: { mode: 'FREE' }, media_ids: [] });
                  } else {
                    setReferenceImage(idea.reference_image ?? null);
                    setGarment({
                      label: idea.name,
                      value: { mode: 'REQUIRED', name: idea.name },
                      outfit_id: idea.outfit_id,
                      media_ids: [],
                    });
                  }
                }}
              />
              {custom && (
                <>
                  <Field label={copy.outfitName}>
                    {(control) => (
                      <Input
                        {...control}
                        value={garment && 'name' in garment.value ? garment.value.name : ''}
                        maxLength={100}
                        onChange={(event) =>
                          setGarment((old) => ({
                            label: event.target.value,
                            value: { mode: 'REQUIRED', name: event.target.value },
                            media_ids: old?.media_ids ?? [],
                          }))
                        }
                      />
                    )}
                  </Field>
                  <MediaPicker
                    repository={repository}
                    tripId={state.trip_id}
                    version={state.plan_version}
                    mediaIds={garment?.media_ids ?? []}
                    onChange={(media_ids) =>
                      setGarment((old) => (old ? { ...old, media_ids } : old))
                    }
                    onBusy={setUploading}
                    disabled={busy || sending}
                  />
                </>
              )}
            </section>
            <section className="grid min-w-0 gap-3 rounded-2xl border border-border p-3">
              <h3 className="text-sm font-semibold">{copy.color}</h3>
              <ColorSuggestions
                variant="editor"
                repository={repository}
                tripId={state.trip_id}
                scope={scope}
                version={state.plan_version}
                selectedOutfitIds={garment?.outfit_id ? [garment.outfit_id] : []}
                selectedHexes={
                  !customColor && color?.value.mode === 'FIXED'
                    ? [color.value.primary_color.hex]
                    : []
                }
                freeSelected={!customColor && color?.value.mode === 'FREE'}
                onCustom={() => setCustomColor(true)}
                onFree={() => {
                  setCustomColor(false);
                  setColor({ label: copy.modes.FREE, value: { mode: 'FREE' } });
                }}
                onPick={(choice) => {
                  setCustomColor(false);
                  setColor({
                    label: choice.name_vi,
                    value: { mode: 'FIXED', primary_color: choice },
                  });
                }}
              />
              {customColor && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={copy.colorName}>
                    {(control) => (
                      <Input
                        {...control}
                        value={colorName}
                        maxLength={80}
                        onChange={(event) => setColorName(event.target.value)}
                      />
                    )}
                  </Field>
                  <Field label={copy.hex}>
                    {(control) => (
                      <Input
                        {...control}
                        value={hex}
                        maxLength={7}
                        placeholder="#327456"
                        onChange={(event) => setHex(event.target.value)}
                      />
                    )}
                  </Field>
                </div>
              )}
            </section>
          </fieldset>
          {validGarment && actualColor && garment && (
            <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-primary/25 bg-primary-soft/40 p-3">
              <OutfitThumbnail
                name={chosenName}
                repository={repository}
                tripId={state.trip_id}
                mediaId={garment.media_ids?.[0]}
                referenceImage={referenceImage}
                version={state.plan_version}
                free={garment.value.mode === 'FREE'}
              />
              <span className="grid min-w-0 gap-1">
                <strong className="text-sm break-words">{chosenName}</strong>
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <i
                    aria-hidden="true"
                    className="size-3 shrink-0 rounded-full border border-border"
                    style={{
                      background:
                        actualColor.value.mode === 'FIXED'
                          ? actualColor.value.primary_color.hex
                          : 'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)',
                    }}
                  />
                  {actualColor.value.mode === 'FIXED'
                    ? actualColor.value.primary_color.name_vi
                    : english
                      ? 'Any colour'
                      : 'Màu tự do'}
                </span>
              </span>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
            <Button variant="ghost" disabled={working || !canDismiss} onClick={onClose}>
              {copy.close}
            </Button>
            <Button
              type="submit"
              loading={busy || sending}
              disabled={working || !validGarment || !actualColor || choices.length >= 10}
            >
              {copy.sendProposal}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
