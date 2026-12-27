import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { authPath } from '@/features/auth/auth-links';
import { useSession } from '@/features/auth/session';
import type { SampleId } from '@/features/trips/sample-itineraries';
import { cn } from '@/lib/utils';

/** Where a trip name typed on the landing page continues: straight into the new-trip form. */
export function draftPath(draft: string, signedIn: boolean, sample?: SampleId) {
  const target = `/app?draft=${encodeURIComponent(draft)}${sample ? `&sample=${sample}` : ''}`;
  return signedIn ? target : authPath('register', target);
}

/** Names a new trip. Left empty, the form opens with an empty name rather than the example. */
export function TripNameBar({ className }: { className?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status } = useSession();
  const [name, setName] = useState('');
  const id = useId();

  function submit(event: FormEvent) {
    event.preventDefault();
    navigate(draftPath(name.trim(), status === 'authenticated'));
  }

  return (
    <form
      onSubmit={submit}
      className={cn(
        'grid w-full max-w-[40rem] gap-3 rounded-[1.75rem] border border-border bg-surface px-3 pt-3.5 pb-3 text-left shadow-pop transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-4 focus-within:ring-ring/20 hover:border-primary/45 sm:flex sm:h-19 sm:items-center sm:rounded-full sm:py-0 sm:pr-2.5 sm:pl-5.5',
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3.5 px-2 sm:px-0">
        <BrandIcon name="map" className="size-7.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <label
            htmlFor={id}
            className="block text-[0.8125rem] leading-[1.125rem] font-semibold text-muted-foreground"
          >
            {t('landing.hero.nameLabel')}
          </label>
          <input
            id={id}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('landing.hero.namePlaceholder')}
            autoComplete="off"
            maxLength={200}
            className="block h-7 w-full min-w-0 bg-transparent text-lg font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted-foreground"
          />
        </div>
      </div>
      <button
        type="submit"
        className="group inline-flex h-13 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary pr-5 pl-6.5 font-bold whitespace-nowrap text-primary-foreground transition-[background-color,scale] hover:bg-primary-hover active:scale-[0.97] motion-reduce:active:scale-100 sm:h-14"
      >
        {t('landing.hero.nameSubmit')}
        <ChevronRight
          className="size-5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
          strokeWidth={2.4}
          aria-hidden="true"
        />
      </button>
    </form>
  );
}
