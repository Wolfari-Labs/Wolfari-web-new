import { useId, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { DropdownMenu as Menu } from 'radix-ui';
import { cn } from '@/lib/utils';
import { Glide } from './glide';

export const DropdownMenu = Menu.Root;
export const DropdownMenuTrigger = Menu.Trigger;
export const DropdownMenuGroup = Menu.Group;
export const DropdownMenuRadioGroup = Menu.RadioGroup;

export function DropdownMenuContent({
  className,
  sideOffset = 8,
  align = 'end',
  ...props
}: ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content
        sideOffset={sideOffset}
        align={align}
        className={cn(
          'z-50 min-w-52 rounded-lg border border-border bg-surface p-1.5 shadow-pop',
          className,
        )}
        {...props}
      />
    </Menu.Portal>
  );
}

const itemClass =
  'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-3 text-sm font-medium outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-muted [&_svg]:size-4 [&_svg]:text-muted-foreground';

export function DropdownMenuItem({ className, ...props }: ComponentProps<typeof Menu.Item>) {
  return <Menu.Item className={cn(itemClass, className)} {...props} />;
}

export function DropdownMenuCheckboxItem({
  children,
  className,
  ...props
}: ComponentProps<typeof Menu.CheckboxItem>) {
  return (
    <Menu.CheckboxItem className={cn(itemClass, className)} {...props}>
      <span
        aria-hidden
        className="grid size-4 shrink-0 place-items-center rounded border border-input text-xs text-primary"
      >
        <Menu.ItemIndicator>{props.checked === 'indeterminate' ? '−' : '✓'}</Menu.ItemIndicator>
      </span>
      {children}
    </Menu.CheckboxItem>
  );
}

export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.RadioItem>) {
  return (
    <Menu.RadioItem className={cn(itemClass, 'pr-8', className)} {...props}>
      {children}
      <Menu.ItemIndicator className="ml-auto text-primary">●</Menu.ItemIndicator>
    </Menu.RadioItem>
  );
}

/** Left and right go along the switch; up and down go through the whole menu as usual. */
function walk(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  const choices = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
  const at = choices.findIndex((choice) => choice === document.activeElement);
  choices[at + (event.key === 'ArrowRight' ? 1 : -1)]?.focus();
}

/** A row of the menu with a small sliding switch at its end. Choosing keeps the menu open. */
export function DropdownMenuSwitch<Value extends string>({
  label,
  value,
  choices,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<'div'>, 'onChange'> & {
  label: string;
  value: Value;
  choices: { value: Value; name: string; face: ReactNode }[];
  onChange: (value: Value, button: HTMLElement) => void;
}) {
  const id = useId();
  return (
    <div className={cn('flex min-h-11 items-center justify-between', className)} {...props}>
      <span id={id}>{label}</span>
      <Menu.RadioGroup
        value={value}
        aria-labelledby={id}
        onKeyDown={walk}
        className="relative isolate flex rounded-full bg-surface-muted p-[3px]"
      >
        <Glide className="rounded-full bg-surface shadow-sm dark:bg-primary-soft" />
        {choices.map((choice) => (
          <Menu.RadioItem
            key={choice.value}
            value={choice.value}
            aria-label={choice.name}
            title={choice.name}
            onSelect={(event) => {
              event.preventDefault();
              if (choice.value !== value) {
                onChange(choice.value, event.currentTarget as HTMLElement);
              }
            }}
            // The pressable part is as tall as the row, the pill itself is not.
            className="relative grid h-[30px] w-10 cursor-pointer place-items-center rounded-full text-[13px] font-semibold text-muted-foreground transition-colors duration-200 outline-none select-none before:absolute before:inset-x-0 before:-inset-y-[7px] before:content-[''] focus-visible:ring-2 focus-visible:ring-primary data-[highlighted]:text-foreground data-[state=checked]:text-primary-soft-foreground [&_svg]:size-[17px]"
          >
            {choice.face}
          </Menu.RadioItem>
        ))}
      </Menu.RadioGroup>
    </div>
  );
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof Menu.Label>) {
  return (
    <Menu.Label
      className={cn('px-3 py-2 text-xs font-semibold text-muted-foreground', className)}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof Menu.Separator>) {
  return <Menu.Separator className={cn('my-1 h-px bg-border', className)} {...props} />;
}
