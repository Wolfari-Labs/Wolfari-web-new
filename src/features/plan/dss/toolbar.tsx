import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { DropdownMenu } from 'radix-ui';
import { CalendarCheck, ChevronDown, Sparkles } from 'lucide-react';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';

export type Tool = 'optimize' | 'validate';

export function DssToolbar({ active, open }: { active: Tool | null; open: (tool: Tool) => void }) {
  const { t } = useTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = useRef<Tool | null>(null);
  const items = (
    [
      { id: 'optimize', Icon: Sparkles },
      { id: 'validate', Icon: CalendarCheck },
    ] as const
  ).filter(({ id }) => config.travelDss[id]);
  if (!items.length) return null;
  const button =
    'inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-muted';
  return (
    <>
      <div className="hidden items-center gap-1.5 @min-[67rem]:flex">
        {items.map(({ id, Icon }) => (
          <button
            key={id}
            type="button"
            className={cn(
              button,
              active === id && 'border-primary/30 bg-primary-soft text-primary-soft-foreground',
            )}
            onClick={() => open(id)}
            aria-expanded={active === id}
          >
            <Icon aria-hidden className="size-4 text-primary" />
            {t(id === 'optimize' ? 'itinerary.dss.optimize' : 'itinerary.dss.validate')}
          </button>
        ))}
      </div>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger
          ref={trigger}
          className={cn(button, '@min-[67rem]:hidden')}
          aria-label={t('itinerary.dss.tools')}
        >
          <Sparkles aria-hidden className="size-4 text-primary" />
          <span className="hidden @min-[48rem]:inline">{t('itinerary.dss.tools')}</span>
          <ChevronDown className="size-3.5" aria-hidden />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            onCloseAutoFocus={(event) => {
              const item = selected.current;
              if (!item) return;
              selected.current = null;
              event.preventDefault();
              trigger.current?.focus({ preventScroll: true });
              open(item);
            }}
            align="end"
            sideOffset={6}
            className="z-50 grid min-w-44 gap-1 rounded-2xl border border-border bg-surface p-1.5 shadow-pop"
          >
            {items.map(({ id, Icon }) => (
              <DropdownMenu.Item
                key={id}
                onSelect={() => {
                  selected.current = id;
                }}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-semibold text-ink outline-none data-[highlighted]:bg-primary-soft"
              >
                <Icon className="size-4 text-primary" aria-hidden />
                {t(id === 'optimize' ? 'itinerary.dss.optimize' : 'itinerary.dss.validate')}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  );
}
