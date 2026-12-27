import { useTranslation } from 'react-i18next';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { useTripSettings } from './queries';
import type { Trip } from './trips-repository';

const MAX_COVER = 5 * 1024 * 1024;

/**
 * Saves a chosen file as the trip's cover at once. `say` is told what went wrong, in words, and
 * null when a new try starts.
 */
export function useCoverPick(trip: Trip, say: (problem: string | null) => void) {
  const { t } = useTranslation();
  const { cover } = useTripSettings(trip.id);
  function pick(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type))
      return say(t('workspace.settings.coverType'));
    if (file.size > MAX_COVER) return say(t('workspace.settings.coverSize'));
    say(null);
    cover.mutate(file, {
      onSuccess: () => toast({ title: t('workspace.settings.coverSaved'), tone: 'success' }),
      onError: (failure) => say(t(errorMessageKey(failure))),
    });
  }
  return { cover, pick };
}
