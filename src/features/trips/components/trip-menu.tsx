import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Archive,
  ArchiveRestore,
  Copy,
  FileSpreadsheet,
  Loader2,
  MoreHorizontal,
} from 'lucide-react';
import { BellRing, FileDown, Settings, Share2 } from '@/components/brand/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { GrowCard, GrowRing } from '@/components/ui/grow-card';
import grow from '@/components/ui/grow.module.css';
import { errorMessageKey } from '@/components/ui/states';
import { retryAction, toast } from '@/components/ui/toaster';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import { pdfErrorKey, usePlanPdf, usePlanXlsx } from '../plan-pdf';
import type { TripSettingsSection } from '../trip-settings-sections';
import type { Trip } from '../trips-repository';
import { CreateTripDialog } from './create-trip-dialog';

const ROW =
  'gap-3 text-[15px] data-[highlighted]:[&_svg]:[transform:scale(1.14)_rotate(-5deg)] [&_svg]:size-[22px] [&_svg]:transition-[transform] [&_svg]:duration-200 motion-reduce:[&_svg]:[transform:none]!';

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
  const [copying, setCopying] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const pdf = usePlanPdf(trip);
  const xlsx = usePlanXlsx(trip);
  const making = pdf.isPending || xlsx.isPending;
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

  function downloadXlsx() {
    xlsx.mutate(undefined, {
      onSuccess: () => toast({ title: t('tripAccount.xlsx.done'), tone: 'success' }),
      onError: (failure) =>
        toast({
          title: t(errorMessageKey(failure)),
          tone: 'error',
          action: retryAction(downloadXlsx),
        }),
      onSettled: () => setOpen(false),
    });
  }

  return (
    <>
      {copying && (
        <CreateTripDialog
          key={trip.id}
          defaultOpen
          source={trip}
          onClosed={() => setCopying(false)}
        />
      )}
      {/* The menu stays open while a file is being made, so its progress stays in view. */}
      <DropdownMenu open={open} onOpenChange={(next) => !making && setOpen(next)}>
        <DropdownMenuTrigger
          ref={button}
          aria-label={t('workspace.more')}
          className={cn(
            grow.face,
            'grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground data-[state=open]:text-primary',
          )}
        >
          <GrowRing />
          <span aria-hidden="true" className={cn(grow.nod, 'grid')}>
            <MoreHorizontal className="size-5" />
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          collisionPadding={8}
          className={cn(grow.frame, 'w-60 [--corner:20px]')}
        >
          <GrowCard
            button={button}
            className="max-h-(--radix-dropdown-menu-content-available-height) p-2"
          >
            {owner && (
              <DropdownMenuItem
                data-row=""
                className={ROW}
                onSelect={() => onOpen(archived ? 'manage' : 'details')}
              >
                <Settings aria-hidden="true" />
                {t('workspace.settings.open')}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              data-row=""
              className={ROW}
              aria-busy={pdf.isPending || undefined}
              onSelect={(event) => {
                event.preventDefault();
                if (!making) download();
              }}
            >
              {pdf.isPending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <FileDown aria-hidden="true" />
              )}
              {pdf.isPending ? t('tripAccount.pdf.making') : t('tripAccount.pdf.menu')}
            </DropdownMenuItem>
            <DropdownMenuItem
              data-row=""
              className={ROW}
              aria-busy={xlsx.isPending || undefined}
              onSelect={(event) => {
                event.preventDefault();
                if (!making) downloadXlsx();
              }}
            >
              {xlsx.isPending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <FileSpreadsheet aria-hidden="true" />
              )}
              {xlsx.isPending ? t('tripAccount.xlsx.making') : t('tripAccount.xlsx.menu')}
            </DropdownMenuItem>
            <DropdownMenuItem data-row="" className={ROW} onSelect={() => setCopying(true)}>
              <Copy aria-hidden="true" />
              {t('tripAccount.copy.menu')}
            </DropdownMenuItem>
            {owner && config.features.share && (
              <DropdownMenuItem data-row="" className={ROW} onSelect={() => onOpen('share')}>
                <Share2 aria-hidden="true" />
                {t('share.menu')}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem data-row="" className={ROW} onSelect={() => onOpen('reminders')}>
              <BellRing aria-hidden="true" />
              {t('tripAccount.reminders.menu')}
            </DropdownMenuItem>
            {owner && (
              <>
                <DropdownMenuSeparator data-row="" className="mx-3 my-1.5" />
                <DropdownMenuItem data-row="" className={ROW} onSelect={() => onOpen('manage')}>
                  {archived ? (
                    <ArchiveRestore aria-hidden="true" />
                  ) : (
                    <Archive aria-hidden="true" />
                  )}
                  {t(
                    archived
                      ? 'tripAccount.lifecycle.reopen.title'
                      : 'tripAccount.lifecycle.archive.title',
                  )}
                </DropdownMenuItem>
              </>
            )}
          </GrowCard>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
