import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { useDresscodeCopy } from './dresscode-copy';
import { MediaPicker } from './reference-media';
import type { Command, DresscodeRepository, Proposal, Workflow } from './dresscode-types';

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
      <DialogContent
        title={copy.proposeOutfit}
        className="p-4 sm:w-[min(94vw,40rem)] sm:rounded-[20px] sm:p-5 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight"
      >
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || uploading) return;
            if (!name.trim()) {
              setError(copy.invalid);
              return;
            }
            if (mediaIds.length > 1) {
              setError(copy.singleConceptImage);
              return;
            }
            void onSend({
              kind: 'add-option',
              proposal_id: proposal.id,
              attribute: 'GARMENT',
              label: name.trim(),
              value: { mode: 'REQUIRED', name: name.trim() },
              media_ids: mediaIds,
            }).then(onClose, () => setError(copy.error));
          }}
        >
          <fieldset
            disabled={busy || uploading}
            className="grid gap-3 rounded-2xl border border-primary/30 bg-surface-muted/60 p-3"
          >
            <Field
              label={copy.outfitName}
              className="[&_label]:text-xs [&_label]:text-muted-foreground"
            >
              {(control) => (
                <Input
                  {...control}
                  className="min-h-10 rounded-xl border-border px-3 text-sm text-ink"
                  maxLength={100}
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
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
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
            <Button
              variant="ghost"
              size="sm"
              className="min-h-10 rounded-xl px-3"
              disabled={!canDismiss || uploading}
              onClick={onClose}
            >
              {copy.close}
            </Button>
            <Button
              type="submit"
              size="sm"
              className="min-h-10 rounded-xl px-3"
              loading={busy}
              disabled={busy || uploading}
            >
              {copy.sendProposal}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
