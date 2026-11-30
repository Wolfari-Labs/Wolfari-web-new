import { useSyncExternalStore } from 'react';
import { Toast } from 'radix-ui';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export interface ToastMessage {
  id: number;
  title: string;
  description?: string;
  tone?: 'success' | 'error' | 'info';
}

let items: ToastMessage[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Shows a short, auto-dismissed message announced to screen readers. */
export function toast(message: Omit<ToastMessage, 'id'>) {
  items = [...items, { ...message, id: nextId++ }].slice(-3);
  emit();
}
function dismiss(id: number) {
  items = items.filter((item) => item.id !== id);
  emit();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function Toaster() {
  const { t } = useTranslation();
  const messages = useSyncExternalStore(subscribe, () => items);
  return (
    <Toast.Provider swipeDirection="down" duration={5000}>
      {messages.map((message) => (
        <Toast.Root
          key={message.id}
          type={message.tone === 'error' ? 'foreground' : 'background'}
          onOpenChange={(open) => !open && dismiss(message.id)}
          className={cn(
            'flex items-start gap-3 rounded-lg border bg-surface p-4 shadow-pop',
            message.tone === 'error' && 'border-danger/40',
            message.tone === 'success' && 'border-success/40',
          )}
        >
          <div className="grid flex-1 gap-0.5">
            <Toast.Title className="font-semibold">{message.title}</Toast.Title>
            {message.description && (
              <Toast.Description className="text-sm text-muted-foreground">
                {message.description}
              </Toast.Description>
            )}
          </div>
          <Toast.Close
            aria-label={t('common.close')}
            className="-m-2 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-muted"
          >
            <X className="size-4" aria-hidden="true" />
          </Toast.Close>
        </Toast.Root>
      ))}
      <Toast.Viewport className="fixed inset-x-3 bottom-3 z-[60] mx-auto grid max-w-md gap-2 outline-none sm:right-5 sm:left-auto sm:mx-0" />
    </Toast.Provider>
  );
}
