/** The look of a form field. */
export const fieldBase =
  'w-full rounded-md border border-input bg-surface px-3.5 text-base text-foreground placeholder:text-muted-foreground/80 transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger aria-invalid:ring-danger/20';

/** A one-line field, for controls that draw their own input. */
export const inputClass = `${fieldBase} min-h-11 py-2`;
