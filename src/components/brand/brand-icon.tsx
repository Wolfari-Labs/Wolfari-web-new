import { cn } from '@/lib/utils';
import { BRAND_ICONS, type BrandIconName } from './brand-icons';

export type { BrandIconName };

/**
 * A full-colour icon from the Wolfari set. Decorative by default; pass `label` when the icon is
 * the only thing that says what it means.
 */
export function BrandIcon({
  name,
  className,
  label,
}: {
  name: BrandIconName;
  className?: string;
  label?: string;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-icon={name}
      className={cn('size-6 shrink-0', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      // Static markup from the bundled icon set, never user input.
      dangerouslySetInnerHTML={{ __html: BRAND_ICONS[name] }}
    />
  );
}
