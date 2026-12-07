import { Input } from '@/components/ui/input';

/** Display whole VND with grouping while keeping the form value as at most twelve digits. */
export function BudgetInput({
  value,
  onChange,
  ...control
}: {
  value: string;
  onChange: (digits: string) => void;
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  return (
    <Input
      {...control}
      type="text"
      inputMode="numeric"
      placeholder="15.000.000"
      value={value.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
      onChange={(event) => {
        const input = event.currentTarget;
        const raw = input.value;
        const digits = raw.replace(/\D/g, '');
        const normalized = digits.replace(/^0+(?=\d)/, '');
        const next = normalized.slice(0, 12);
        const formatted = next.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        const beforeCaret = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, '');
        const digitCount = Math.max(
          0,
          Math.min(next.length, beforeCaret.length - (digits.length - normalized.length)),
        );
        let caret = 0;
        let seen = 0;
        while (caret < formatted.length && seen < digitCount) {
          if (formatted[caret] !== '.') seen++;
          caret++;
        }
        // Keep the caret by the edited digit instead of moving it to the end after formatting.
        input.value = formatted;
        input.setSelectionRange(caret, caret);
        onChange(next);
      }}
      onKeyDown={(event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const input = event.currentTarget;
        const caret = input.selectionStart;
        if (caret === null || caret !== input.selectionEnd) return;
        // Backspace/Delete at a separator should remove the adjacent digit.
        if (event.key === 'Backspace' && input.value[caret - 1] === '.')
          input.setSelectionRange(caret - 1, caret - 1);
        else if (event.key === 'Delete' && input.value[caret] === '.')
          input.setSelectionRange(caret + 1, caret + 1);
      }}
    />
  );
}
