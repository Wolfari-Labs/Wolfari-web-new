import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, LoaderCircle } from 'lucide-react';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { settingsSections } from '../trip-settings-sections';
import type { Trip } from '../trips-repository';
import { useCoverPick } from '../use-cover-pick';
import { Cover } from './trip-card';
import styles from './trip-overview.module.css';

/** Choosing the photo right where it shows. While the trip still has the default one, it says so. */
function CoverButton({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const { cover, pick } = useCoverPick(trip, (problem) => {
    if (problem) toast({ title: problem, tone: 'error' });
  });
  const own = trip.cover_image_available;
  const Icon = cover.isPending ? LoaderCircle : Camera;
  return (
    <>
      <button
        type="button"
        disabled={cover.isPending}
        aria-label={own ? t('overview.changeCover') : undefined}
        title={own ? t('overview.changeCover') : undefined}
        onClick={() => input.current?.click()}
        className={cn(styles.pick, own && styles.icon)}
      >
        <Icon aria-hidden="true" className={cover.isPending ? 'animate-spin' : undefined} />
        {!own && t('workspace.settings.coverPick')}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/jpeg,image/png"
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </>
  );
}

/** The trip's photo across the top of its overview, with where the trip stands laid over it. */
export function TripHero({
  trip,
  label,
  children,
}: {
  trip: Trip;
  label: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className={styles.hero}>
      <Cover trip={trip} large wait className={styles.photo} />
      <span aria-hidden="true" className={styles.veil} />
      <div>{children}</div>
      {settingsSections(trip).includes('details') && <CoverButton trip={trip} />}
    </section>
  );
}
