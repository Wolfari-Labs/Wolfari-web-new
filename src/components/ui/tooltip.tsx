import type { ComponentProps } from 'react';
import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className,
  sideOffset = 8,
  collisionPadding = 8,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'z-[60] max-w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface px-3 py-2 text-xs leading-relaxed font-medium text-foreground shadow-pop min-[661px]:text-[13px]',
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}
