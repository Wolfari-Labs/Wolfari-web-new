import { useSyncExternalStore, type CSSProperties } from 'react';
import { Toast } from 'radix-ui';
import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BrandIcon, type BrandIconName } from '@/components/brand/brand-icon';
import i18n from '@/i18n';
import { cn } from '@/lib/utils';

export type ToastTone = 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface ToastMessage {
  id: number;
  title: string;
  description?: string;
  tone?: ToastTone;
  /** A one-tap fix shown in the toast, such as "Undo" or "Retry". */
  action?: { label: string; onClick: () => void };
  /**
   * `pill` is a small dark confirmation for quick actions like copying a link; `notice` is a new
   * notification arriving: its own icon and tint, an eyebrow line and a short body.
   */
  variant?: 'card' | 'pill' | 'notice';
  /** For `notice`: the kind's icon and its tile classes. */
  notice?: { icon: BrandIconName; tile: string; eyebrow: string };
}

let items: ToastMessage[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/**
 * Shows a short, auto-dismissed message announced to screen readers. Errors stay 8 seconds,
 * `loading` stays until `dismissToast` is called with the returned id.
 */
export function toast(message: Omit<ToastMessage, 'id'>) {
  const id = nextId++;
  items = [...items, { ...message, id }].slice(-3);
  emit();
  return id;
}
export function dismissToast(id: number) {
  items = items.filter((item) => item.id !== id);
  emit();
}
/** A "Retry" button for an error toast; only for writes that are safe to send again. */
export const retryAction = (run: () => void) => ({ label: i18n.t('common.retry'), onClick: run });
/** An "Undo" button that runs the opposite of what was just done. */
export const undoAction = (run: () => void) => ({ label: i18n.t('common.undo'), onClick: run });

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const tones: Record<
  ToastTone,
  {
    color: string;
    deep: string;
    soft: string;
    icon: 'success' | 'error' | 'warning' | 'info' | 'sync';
  }
> = {
  success: {
    color: 'var(--success)',
    deep: 'var(--success)',
    soft: 'var(--success-soft)',
    icon: 'success',
  },
  error: {
    color: 'var(--danger)',
    deep: 'var(--danger)',
    soft: 'var(--danger-soft)',
    icon: 'error',
  },
  warning: {
    color: 'var(--sun)',
    deep: 'var(--sun-soft-foreground)',
    soft: 'var(--sun-soft)',
    icon: 'warning',
  },
  info: { color: 'var(--info)', deep: 'var(--info)', soft: 'var(--info-soft)', icon: 'info' },
  loading: { color: 'var(--info)', deep: 'var(--info)', soft: 'var(--info-soft)', icon: 'sync' },
};

function durationOf(message: ToastMessage) {
  if (message.tone === 'loading') return Infinity;
  return message.tone === 'error' ? 8000 : 5000;
}

/** Thin ring around the close button that empties as the toast runs out of time. */
function CountdownRing({ duration }: { duration: number }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className="absolute inset-0 size-full -rotate-90">
      <circle cx="18" cy="18" r="15" fill="none" strokeWidth="2.5" className="stroke-border" />
      <circle
        cx="18"
        cy="18"
        r="15"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        pathLength={100}
        className="toast-ring"
        style={{ stroke: 'var(--toast-tone)', animationDuration: `${duration}ms` }}
      />
    </svg>
  );
}

export function Toaster() {
  const { t } = useTranslation();
  const messages = useSyncExternalStore(subscribe, () => items);
  return (
    <Toast.Provider swipeDirection="right">
      {messages.map((message, index) => {
        const tone = tones[message.tone ?? 'info'];
        const duration = durationOf(message);
        const depth = messages.length - 1 - index;
        const style = {
          '--toast-tone': tone.color,
          '--toast-deep': tone.deep,
          '--toast-depth': depth,
        } as CSSProperties;
        const close = (
          <Toast.Close
            aria-label={t('common.close')}
            className={cn(
              'relative grid size-9 shrink-0 place-items-center rounded-full transition-colors',
              message.variant === 'pill'
                ? 'text-white/70 hover:bg-white/12 hover:text-white dark:text-[#0F3A45]/70 dark:hover:bg-[#0F3A45]/10'
                : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground',
            )}
          >
            {Number.isFinite(duration) && message.variant !== 'pill' && (
              <CountdownRing duration={duration} />
            )}
            <X className="size-3.5" aria-hidden="true" />
          </Toast.Close>
        );
        const action = message.action && (
          <Toast.Action
            altText={message.action.label}
            onClick={message.action.onClick}
            className={cn(
              'shrink-0 font-extrabold whitespace-nowrap transition-colors',
              message.variant === 'pill'
                ? 'h-[30px] rounded-full bg-white/12 px-3 text-[13px] text-[#5FE0DE] hover:bg-white/20'
                : 'h-8 rounded-[10px] px-3 text-[13px] text-[var(--toast-deep)] [background:color-mix(in_srgb,var(--toast-tone)_10%,transparent)] hover:[background:color-mix(in_srgb,var(--toast-tone)_18%,transparent)]',
            )}
          >
            {message.action.label}
          </Toast.Action>
        );

        if (message.variant === 'pill')
          return (
            <Toast.Root
              key={message.id}
              duration={duration}
              type={message.tone === 'error' ? 'foreground' : 'background'}
              onOpenChange={(open) => !open && dismissToast(message.id)}
              style={style}
              className="toast-item flex items-center gap-3 justify-self-center rounded-full bg-[#0F3A45] py-2 pr-2 pl-3.5 text-white shadow-[0_14px_30px_-10px_rgb(15_58_69/0.5)] sm:justify-self-end dark:bg-[#E6F7F6] dark:text-[#0F3A45]"
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#6CB33F] text-white">
                <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
              </span>
              <Toast.Title className="text-sm font-bold">{message.title}</Toast.Title>
              {action}
              {!message.action && close}
            </Toast.Root>
          );

        return (
          <Toast.Root
            key={message.id}
            duration={duration}
            type={message.tone === 'error' ? 'foreground' : 'background'}
            onOpenChange={(open) => !open && dismissToast(message.id)}
            style={style}
            className="toast-item relative flex items-center gap-3 rounded-[22px] border border-[color-mix(in_srgb,var(--toast-tone)_25%,var(--border))] p-3 shadow-[0_14px_36px_-12px_rgb(var(--shadow-color)/0.3),0_2px_6px_rgb(var(--shadow-color)/0.05)] [background:linear-gradient(90deg,color-mix(in_srgb,var(--toast-tone)_8%,var(--surface))_0%,var(--surface)_42%)]"
          >
            {message.notice ? (
              <span
                className={cn(
                  'toast-icon grid size-12 shrink-0 place-items-center self-start rounded-2xl',
                  message.notice.tile,
                )}
              >
                <BrandIcon name={message.notice.icon} className="size-7" />
              </span>
            ) : (
              <span
                className="toast-icon grid size-11 shrink-0 place-items-center rounded-[15px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--toast-tone)_15%,transparent)]"
                style={{ background: tone.soft }}
              >
                <BrandIcon
                  name={tone.icon}
                  className={cn(
                    'size-6',
                    message.tone === 'loading' && 'animate-spin [animation-duration:1.6s]',
                  )}
                />
              </span>
            )}
            <div className="grid min-w-0 flex-1 gap-0.5">
              {message.notice && (
                <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.06em] text-muted-foreground uppercase">
                  <img src="/brand/wolfari-mark.png" alt="" className="h-4 w-auto" />
                  {message.notice.eyebrow}
                </p>
              )}
              <Toast.Title className="text-[15px] font-extrabold text-ink">
                {message.title}
              </Toast.Title>
              {message.description && (
                <Toast.Description
                  className={cn(
                    'text-[13px] leading-snug text-muted-foreground',
                    message.notice && 'line-clamp-2',
                  )}
                >
                  {message.description}
                </Toast.Description>
              )}
            </div>
            {depth === 0 && messages.length > 1 && (
              <span className="toast-more absolute -top-2.5 right-12 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-extrabold text-muted-foreground shadow-sm">
                {t('common.moreCount', { count: messages.length - 1 })}
              </span>
            )}
            {action}
            {close}
          </Toast.Root>
        );
      })}
      <Toast.Viewport className="toast-stack fixed inset-x-3 bottom-3 z-[60] mx-auto grid max-w-[30rem] gap-2 outline-none sm:top-5 sm:right-5 sm:bottom-auto sm:left-auto sm:mx-0 sm:w-[30rem]" />
    </Toast.Provider>
  );
}
