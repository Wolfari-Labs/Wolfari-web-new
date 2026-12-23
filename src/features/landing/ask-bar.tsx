import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from 'lucide-react';
import { WolfMark } from '@/components/brand/logo';
import { authPath } from '@/features/auth/auth-links';
import { useSession } from '@/features/auth/session';
import type { SampleId } from '@/features/trips/sample-itineraries';
import { cn } from '@/lib/utils';

/** Where a trip idea typed on the landing page continues: straight into a new-trip draft. */
export function draftPath(draft: string, signedIn: boolean, sample?: SampleId) {
  const target = `/app?draft=${encodeURIComponent(draft)}${sample ? `&sample=${sample}` : ''}`;
  return signedIn ? target : authPath('register', target);
}

export function AskBar({ size = 'lg', className }: { size?: 'lg' | 'md'; className?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status } = useSession();
  const [value, setValue] = useState('');
  const id = useId();
  const placeholder = t('landing.hero.askPlaceholder');

  function submit(event: FormEvent) {
    event.preventDefault();
    const draft = (value.trim() || placeholder.replace(/…$/, '')).slice(0, 200);
    navigate(draftPath(draft, status === 'authenticated'));
  }

  return (
    <form
      onSubmit={submit}
      className={cn(
        'rounded-full bg-gradient-to-r from-primary via-info to-accent p-[2px] shadow-pop',
        className,
      )}
    >
      <div
        className={cn(
          'flex items-center gap-2 rounded-full bg-surface pr-2 pl-2 sm:gap-3',
          size === 'lg' ? 'h-16 sm:h-[4.5rem]' : 'h-14',
        )}
      >
        <WolfMark
          className={cn('shrink-0 rounded-full', size === 'lg' ? 'size-11 sm:size-12' : 'size-10')}
        />
        <label
          htmlFor={id}
          className="hidden shrink-0 bg-gradient-to-r from-primary to-info bg-clip-text text-lg font-extrabold text-transparent sm:block"
        >
          {t('landing.hero.askLabel')}
        </label>
        <input
          id={id}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={placeholder}
          aria-label={t('landing.hero.askLabel')}
          aria-describedby={`${id}-hint`}
          maxLength={200}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-lg"
        />
        <span id={`${id}-hint`} className="sr-only">
          {t('landing.hero.askHint')}
        </span>
        <button
          type="submit"
          aria-label={t('landing.hero.askSubmit')}
          className={cn(
            'inline-flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform hover:scale-105 hover:bg-primary-hover',
            size === 'lg' ? 'size-12 sm:size-14' : 'size-11',
          )}
        >
          <ArrowUp className="size-6" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
