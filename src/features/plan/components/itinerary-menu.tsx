import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreHorizontal } from 'lucide-react';
import type { BrandIconName } from '@/components/brand/brand-icons';
import { BrandIcon } from '@/components/brand/brand-icon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export interface MenuChoice {
  id: string;
  icon: BrandIconName;
  title: string;
  body: string;
  run: () => void;
}

/** What people need now and then, kept out of the way of the day itself. */
export function ItineraryMenu({ choices }: { choices: MenuChoice[] }) {
  const { t } = useTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const picked = useRef<MenuChoice | null>(null);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        ref={trigger}
        aria-label={t('dayView.bar.more')}
        className="grid size-10 place-items-center rounded-[10px] text-muted-foreground transition-colors hover:bg-surface-muted hover:text-ink data-[state=open]:bg-surface-muted"
      >
        <MoreHorizontal className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-[min(21rem,calc(100vw-2rem))] rounded-2xl p-2"
        onCloseAutoFocus={(event) => {
          const choice = picked.current;
          if (!choice) return;
          picked.current = null;
          // The choice opens from the menu's own button, so closing it later comes back here.
          event.preventDefault();
          trigger.current?.focus({ preventScroll: true });
          choice.run();
        }}
      >
        {choices.map((choice) => (
          <DropdownMenuItem
            key={choice.id}
            aria-label={choice.title}
            onSelect={() => {
              picked.current = choice;
            }}
            className="min-h-14 gap-3 rounded-xl px-3 py-2"
          >
            <BrandIcon name={choice.icon} className="!size-7 shrink-0" />
            <span className="grid min-w-0">
              <span className="text-[15px] leading-5 font-semibold text-ink">{choice.title}</span>
              <span className="text-[13px] leading-[18px] text-muted-foreground">
                {choice.body}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
