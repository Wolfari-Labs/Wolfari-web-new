import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useDresscodeCopy } from './dresscode-copy';
import { selectClass } from './dresscode-editor';
import { MediaPicker } from './reference-media';
import type {
  Command,
  DresscodeRepository,
  GarmentRule,
  Proposal,
  Workflow,
} from './dresscode-types';

export function PhotoProposalDialog({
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
  const { copy } = useDresscodeCopy();
  const [name, setName] = useState('');
  const [mode, setMode] = useState<GarmentRule['mode']>('RECOMMENDED');
  const [variants, setVariants] = useState('');
  const [description, setDescription] = useState('');
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && canDismiss && !uploading) onClose();
      }}
    >
      <DialogContent title={copy.proposeOutfit} className="sm:w-[min(94vw,40rem)]">
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || uploading) return;
            if ((mode === 'REQUIRED' || mode === 'RECOMMENDED') && !name.trim()) {
              setError(copy.invalid);
              return;
            }
            const value: GarmentRule =
              mode === 'REQUIRED' || mode === 'RECOMMENDED'
                ? {
                    mode,
                    name: name.trim(),
                    accepted_variants: variants
                      .split('\n')
                      .map((v) => v.trim())
                      .filter(Boolean),
                  }
                : { mode };
            void onSend({
              kind: 'add-option',
              proposal_id: proposal.id,
              attribute: 'GARMENT',
              label: name.trim() || copy.modes[mode],
              value,
              media_ids: mediaIds,
              description: description.trim() || null,
            }).then(onClose, () => setError(copy.error));
          }}
        >
          <fieldset disabled={busy || uploading} className="grid gap-3">
            <Field label={copy.garment}>
              {(control) => (
                <select
                  {...control}
                  className={selectClass}
                  value={mode}
                  onChange={(event) => setMode(event.target.value as GarmentRule['mode'])}
                >
                  {(['REQUIRED', 'RECOMMENDED', 'FREE', 'INHERIT'] as const).map((value) => (
                    <option key={value} value={value}>
                      {copy.modes[value]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={copy.outfitName}>
              {(control) => (
                <Input
                  {...control}
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              )}
            </Field>
            <Field label={copy.variants}>
              {(control) => (
                <Textarea
                  {...control}
                  rows={2}
                  value={variants}
                  onChange={(event) => setVariants(event.target.value)}
                />
              )}
            </Field>
            <Field label={copy.description}>
              {(control) => (
                <Textarea
                  {...control}
                  rows={2}
                  maxLength={1000}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              )}
            </Field>
          </fieldset>
          <MediaPicker
            repository={repository}
            tripId={state.trip_id}
            version={state.plan_version}
            mediaIds={mediaIds}
            onChange={setMediaIds}
            onBusy={setUploading}
            disabled={busy}
          />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={!canDismiss || uploading} onClick={onClose}>
              {copy.close}
            </Button>
            <Button type="submit" loading={busy} disabled={busy || uploading}>
              {copy.sendProposal}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
