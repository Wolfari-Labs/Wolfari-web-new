import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Section title on the 12-column page grid: eyebrow and headline on the left (7 columns), the
 * supporting sentence and any controls on the right (5 columns), bottoms aligned. Stacks on phones.
 */
export function SectionHeading({
  eyebrow,
  lead,
  accent,
  body,
  actions,
  onDark = false,
  className,
}: {
  eyebrow?: string;
  lead: string;
  accent?: string;
  body?: string;
  actions?: ReactNode;
  /** White text for dark bands. */
  onDark?: boolean;
  className?: string;
}) {
  const side = Boolean(body) || actions !== undefined;
  return (
    <div
      className={cn(
        side && 'grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-end lg:gap-10',
        className,
      )}
    >
      <div className={cn(side && 'lg:col-span-7')}>
        {eyebrow && (
          <p
            className={cn(
              'text-sm font-bold tracking-[0.14em] uppercase',
              onDark ? 'text-[#9ff0d6]' : 'text-primary',
            )}
          >
            {eyebrow}
          </p>
        )}
        <h2
          className={cn(
            'mt-3 text-[clamp(2.25rem,4.6vw,3.5rem)] leading-[1.04] font-extrabold tracking-[-0.035em] text-balance',
            onDark ? 'text-white' : 'text-ink',
          )}
        >
          {lead}
          {accent && (
            <span
              className={cn(
                'block font-serif font-normal tracking-[-0.01em] italic',
                onDark ? 'text-[#9ff0d6]' : 'text-primary',
              )}
            >
              {accent}
            </span>
          )}
        </h2>
      </div>
      {side && (
        <div className="flex items-end gap-6 lg:col-span-5">
          {body && (
            <p
              className={cn(
                'max-w-md text-lg text-pretty lg:pb-1',
                onDark ? 'text-white/80' : 'text-muted-foreground',
              )}
            >
              {body}
            </p>
          )}
          {actions && <div className="ml-auto">{actions}</div>}
        </div>
      )}
    </div>
  );
}

/** A feature line used in the spotlight sections: icon tile, short title, one sentence. */
export function FeatureLine({
  icon,
  title,
  body,
  onDark = false,
  tone = 'bg-primary-soft text-primary-soft-foreground',
}: {
  icon: ReactNode;
  title: string;
  body: string;
  onDark?: boolean;
  tone?: string;
}) {
  return (
    <li className="flex gap-4">
      <span
        className={cn(
          'inline-flex size-11 shrink-0 items-center justify-center rounded-2xl [&_svg]:size-5',
          onDark ? 'bg-white/10 text-[#9ff0d6]' : tone,
        )}
        aria-hidden="true"
      >
        {icon}
      </span>
      <span>
        <span className={cn('block font-bold', onDark ? 'text-white' : 'text-ink')}>{title}</span>
        <span className={cn('mt-0.5 block', onDark ? 'text-white/75' : 'text-muted-foreground')}>
          {body}
        </span>
      </span>
    </li>
  );
}
