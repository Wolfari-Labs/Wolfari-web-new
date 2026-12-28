import { Avatar as AvatarPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

const TONES = [
  'bg-primary-soft text-primary-soft-foreground',
  'bg-accent-soft text-accent-soft-foreground',
  'bg-sun-soft text-sun-soft-foreground',
  'bg-info-soft text-info',
];

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters.map((part) => part?.[0]?.toLocaleUpperCase('vi') ?? '').join('') || '?';
}

export function Avatar({
  name,
  src,
  size = 'md',
  className,
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const tone = TONES[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TONES.length];
  return (
    <AvatarPrimitive.Root
      key={src ?? 'initials'}
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold ring-2 ring-surface',
        size === 'sm' && 'size-8 text-xs',
        size === 'md' && 'size-10 text-sm',
        size === 'lg' && 'size-14 text-lg',
        className,
      )}
    >
      {src && <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" />}
      <AvatarPrimitive.Fallback className={cn('flex size-full items-center justify-center', tone)}>
        <span aria-hidden="true">{initials(name)}</span>
        <span className="sr-only">{name}</span>
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
