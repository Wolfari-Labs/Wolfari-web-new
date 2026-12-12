import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Archive, ArchiveRestore, Loader2, MoreHorizontal } from 'lucide-react';
import { BellRing, FileDown, Settings, Share2 } from '@/components/brand/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { retryAction, toast } from '@/components/ui/toaster';
import { config } from '@/lib/config';
import { pdfErrorKey, usePlanPdf } from '../plan-pdf';
import type { TripSettingsSection } from '../trip-settings-sections';
import type { Trip } from '../trips-repository';

/** The trip header's "more" menu: what this person may do with the whole trip. */
export function TripMenu({
  trip,
  onOpen,
}: {
  trip: Trip;
  onOpen: (section: TripSettingsSection) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const pdf = usePlanPdf(trip);
  const owner = trip.current_membership.role === 'OWNER';
  const archived = Boolean(trip.archived_at);

  function download() {
    pdf.mutate(undefined, {
      onSuccess: () => toast({ title: t('tripAccount.pdf.done'), tone: 'success' }),
      onError: (failure) =>
        toast({
          title: t(pdfErrorKey(failure)),
          tone: 'error',
          action: retryAction(download),
        }),
      onSettled: () => setOpen(false),
    });
  }

  return (
    // The menu stays open while the PDF is being made, so its progress stays in view.
    <DropdownMenu open={open} onOpenChange={(next) => !pdf.isPending && setOpen(next)}>
      <DropdownMenuTrigger
        aria-label={t('workspace.more')}
        className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
      >
        <MoreHorizontal className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {owner && (
          <DropdownMenuItem onSelect={() => onOpen(archived ? 'manage' : 'details')}>
            <Settings aria-hidden="true" />
            {t('workspace.settings.open')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          aria-busy={pdf.isPending || undefined}
          onSelect={(event) => {
            event.preventDefault();
            if (!pdf.isPending) download();
          }}
        >
          {pdf.isPending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <FileDown aria-hidden="true" />
          )}
          {pdf.isPending ? t('tripAccount.pdf.making') : t('tripAccount.pdf.menu')}
        </DropdownMenuItem>
        {owner && config.features.share && (
          <DropdownMenuItem onSelect={() => onOpen('share')}>
            <Share2 aria-hidden="true" />
            {t('share.menu')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => onOpen('reminders')}>
          <BellRing aria-hidden="true" />
          {t('tripAccount.reminders.menu')}
        </DropdownMenuItem>
        {owner && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onOpen('manage')}>
              {archived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}
              {t(
                archived
                  ? 'tripAccount.lifecycle.reopen.title'
                  : 'tripAccount.lifecycle.archive.title',
              )}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
