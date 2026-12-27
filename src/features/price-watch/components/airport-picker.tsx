import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Popover } from 'radix-ui';
import { PlaneLanding, PlaneTakeoff } from 'lucide-react';
import { Field, Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { airportLabel, searchAirports, type Airports } from '../airports';

/** Keep the user's search separate from the airport code sent to Automation. */
export function AirportPicker({
  field,
  airports,
  value,
  onChange,
  error,
}: {
  field: 'origin' | 'destination';
  airports: Airports;
  value: string;
  onChange: (code: string) => void;
  error?: string;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const label = t(`priceWatch.form.${field}`);
  const Icon = field === 'origin' ? PlaneTakeoff : PlaneLanding;
  const { matches, manual } = searchAirports(airports, query ?? '');
  const options = matches.slice(0, 30).map((airport) => airport.code);
  if (manual) options.push(manual);

  function choose(code: string) {
    onChange(code);
    setQuery(null);
    setOpen(false);
    setActive(-1);
    input.current?.select();
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && open) {
      event.preventDefault();
      const code =
        options[active] ??
        (query ? value || (options.length === 1 ? options[0] : undefined) : undefined);
      if (code) choose(code);
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    setOpen(true);
    if (!options.length) return;
    const next =
      event.key === 'ArrowDown'
        ? (active + 1) % options.length
        : (active <= 0 ? options.length : active) - 1;
    setActive(next);
    requestAnimationFrame(() =>
      document.getElementById(`${listId}-${next}`)?.scrollIntoView?.({ block: 'nearest' }),
    );
  }

  return (
    <Field label={label} error={error} className="min-w-0">
      {(control) => (
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Anchor asChild>
            <div className="relative">
              <Icon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-primary"
              />
              <Input
                {...control}
                ref={input}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
                autoComplete="off"
                spellCheck={false}
                className="pl-9 placeholder:text-sm"
                placeholder={t('priceWatch.form.airportPlaceholder')}
                value={query ?? airportLabel(airports, value)}
                onFocus={(event) => {
                  event.target.select();
                  setOpen(true);
                }}
                onClick={() => setOpen(true)}
                onKeyDown={keys}
                onChange={(event) => {
                  const text = event.target.value;
                  setQuery(text);
                  setOpen(true);
                  setActive(-1);
                  onChange(searchAirports(airports, text).resolved);
                }}
                onBlur={() => {
                  if (value) setQuery(null);
                  setOpen(false);
                  setActive(-1);
                }}
              />
            </div>
          </Popover.Anchor>
          <Popover.Portal>
            <Popover.Content
              role="listbox"
              id={listId}
              aria-label={label}
              align="start"
              sideOffset={5}
              collisionPadding={10}
              onOpenAutoFocus={(event) => event.preventDefault()}
              onCloseAutoFocus={(event) => event.preventDefault()}
              onInteractOutside={(event) => {
                if (event.target === input.current) event.preventDefault();
              }}
              onMouseDown={(event) => event.preventDefault()}
              className="z-[60] max-h-[min(17rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 shadow-pop"
            >
              {options.map((code, index) => {
                const airport = airports.get(code);
                const city = airport?.city ?? t('priceWatch.form.useCode');
                const name =
                  airport?.city && airport.city === airport.name
                    ? t('priceWatch.form.airportName', { city })
                    : airport?.name;
                return (
                  <button
                    type="button"
                    tabIndex={-1}
                    key={code}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-label={[city, name, code].filter(Boolean).join(' ')}
                    aria-selected={value === code}
                    className={cn(
                      'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-muted',
                      index === active && 'bg-primary-soft text-primary-soft-foreground',
                    )}
                    onClick={() => choose(code)}
                  >
                    <span>
                      <span className="block font-semibold">{city}</span>
                      {name && <span className="block text-xs text-muted-foreground">{name}</span>}
                    </span>
                    <span className="text-xs font-bold tracking-wide text-muted-foreground">
                      {code}
                    </span>
                  </button>
                );
              })}
              {!options.length && (
                <p role="status" className="p-3 text-sm text-muted-foreground">
                  {t('priceWatch.form.airportMissing')}
                </p>
              )}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </Field>
  );
}
