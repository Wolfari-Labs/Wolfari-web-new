import { cn } from '@/lib/utils';

/** Wolfari's wolf mark: a geometric wolf head facing forward, drawn for this project. */
export function WolfMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn('size-9', className)} aria-hidden="true">
      <rect width="48" height="48" rx="14" className="fill-primary" />
      <path d="M11 13l8 9h10l8-9-1 15-12 11-12-11z" fill="#fff" />
      <path d="M11 13l8 9-4 5zM37 13l-8 9 4 5z" className="fill-sun" />
      <path
        d="M20 27.5l2 2M28 27.5l-2 2"
        stroke="#1b1f24"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M21.5 33.5h5L24 36.2z" fill="#1b1f24" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <WolfMark />
      {!compact && <span className="text-xl font-extrabold tracking-tight">Wolfari</span>}
    </span>
  );
}
