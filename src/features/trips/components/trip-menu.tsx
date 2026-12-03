import { useTranslation } from 'react-i18next';
import { Archive, ArchiveRestore, MoreHorizontal, Settings } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { settingsSections, type TripSettingsSection } from '../trip-settings-sections';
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
  const sections = settingsSections(trip);
  const archived = Boolean(trip.archived_at);
  if (sections.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('workspace.more')}
        className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
      >
        <MoreHorizontal className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onSelect={() => onOpen(sections[0] ?? 'manage')}>
          <Settings aria-hidden="true" />
          {t('workspace.settings.open')}
        </DropdownMenuItem>
        {sections.includes('manage') && (
          <DropdownMenuItem onSelect={() => onOpen('manage')}>
            {archived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}
            {t(
              archived
                ? 'tripAccount.lifecycle.reopen.title'
                : 'tripAccount.lifecycle.archive.title',
            )}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
