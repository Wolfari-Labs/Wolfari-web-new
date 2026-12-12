import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BellOff,
  FlaskConical,
  Loader2,
  MonitorSmartphone,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react';
import { BellRing, Info, TriangleAlert } from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import { isMockPush, type PushDemo } from '../browser-push';
import { useBrowserPush, type PushState } from '../use-browser-push';

const ICON: Record<PushState, LucideIcon> = {
  checking: Loader2,
  'missing-config': ShieldAlert,
  unsupported: BellOff,
  denied: BellOff,
  idle: MonitorSmartphone,
  registered: BellRing,
  error: TriangleAlert,
};
const STATE_KEY = {
  checking: 'checking',
  'missing-config': 'missingConfig',
  unsupported: 'unsupported',
  denied: 'denied',
  idle: 'idle',
  registered: 'registered',
  error: 'error',
} as const satisfies Record<PushState, string>;
const DEMOS: PushDemo[] = ['ask', 'denied', 'unsupported', 'missing-config'];
const DEMO_KEY = {
  ask: 'ask',
  denied: 'denied',
  unsupported: 'unsupported',
  'missing-config': 'missingConfig',
} as const satisfies Record<PushDemo, string>;

/**
 * Settings → Notifications: register this browser for push through `/me/devices`. The permission
 * prompt only opens from the button.
 */
export function BrowserPushPanel({ pushEnabled }: { pushEnabled: boolean }) {
  const { t } = useTranslation();
  const { account } = useRepositories();
  const push = useBrowserPush();
  const [asking, setAsking] = useState(false);
  const Icon = ICON[push.state];
  const canEnable = ['idle', 'error'].includes(push.state);
  const canDisable = ['registered', 'error'].includes(push.state);
  const message =
    push.problem === 'dismissed'
      ? t('tripAccount.push.dismissed')
      : push.problem === 'enable'
        ? t('tripAccount.push.enableFailed')
        : push.problem === 'disable'
          ? t('tripAccount.push.disableFailed')
          : t(`tripAccount.push.state.${STATE_KEY[push.state]}`);
  const tone =
    push.state === 'registered'
      ? 'bg-success-soft text-success'
      : push.state === 'error' || push.state === 'denied'
        ? 'bg-warning-soft text-warning'
        : 'bg-surface-muted text-foreground';

  return (
    <section
      aria-labelledby="browser-push"
      className="overflow-hidden rounded-[24px] border border-border bg-surface"
    >
      <header className="flex items-start gap-3 border-b border-border bg-surface-muted/60 px-5 py-4 sm:px-6">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-surface text-ink">
          <MonitorSmartphone className="size-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="browser-push" className="text-base font-bold text-ink">
            {t('tripAccount.push.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('tripAccount.push.hint')}</p>
        </div>
      </header>
      <div className="grid gap-4 p-5 sm:p-6">
        <p
          role="status"
          className={cn('flex items-start gap-3 rounded-2xl px-4 py-3 text-sm font-medium', tone)}
        >
          <Icon
            className={cn('mt-0.5 size-4 shrink-0', push.state === 'checking' && 'animate-spin')}
            aria-hidden="true"
          />
          {push.busy ? t('tripAccount.push.working') : message}
        </p>
        {push.state === 'registered' && !pushEnabled && (
          <p className="text-sm text-warning">{t('tripAccount.push.switchedOff')}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {canEnable && (
            <Button
              loading={push.busy}
              // A first time is explained in our own words before the browser's prompt.
              onClick={() => (push.state === 'idle' ? setAsking(true) : void push.enable())}
            >
              {push.state === 'error' ? t('tripAccount.push.retry') : t('tripAccount.push.enable')}
            </Button>
          )}
          <Dialog open={asking} onOpenChange={setAsking}>
            <DialogContent
              title={t('system.push.title')}
              description={t('system.push.body')}
              badge={{ icon: 'bell', tone: 'primary' }}
            >
              <DialogActions>
                <Button variant="outline" onClick={() => setAsking(false)}>
                  {t('system.push.later')}
                </Button>
                <Button
                  onClick={() => {
                    setAsking(false);
                    void push.enable();
                  }}
                >
                  {t('system.push.allow')}
                </Button>
              </DialogActions>
            </DialogContent>
          </Dialog>
          {canDisable && (
            <Button variant="outline" disabled={push.busy} onClick={() => void push.disable()}>
              {t('tripAccount.push.disable')}
            </Button>
          )}
        </div>
        <div className="grid gap-2 rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
          <p className="flex gap-3">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t('tripAccount.push.delivery')}
          </p>
          <p className="pl-7">{t('tripAccount.push.shared')}</p>
        </div>
        {config.dataMode === 'mock' && isMockPush(account.browserPush) && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-sun-soft px-4 py-2.5 text-sm text-sun-soft-foreground">
            <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
            <label htmlFor="push-demo" className="font-semibold">
              {t('tripAccount.push.demo')}
            </label>
            <select
              id="push-demo"
              value={account.browserPush.demo}
              onChange={(event) => {
                if (!isMockPush(account.browserPush)) return;
                account.browserPush.setDemo(event.target.value as PushDemo);
                push.refresh();
              }}
              className="min-h-9 rounded-md border border-input bg-surface px-2 text-sm text-foreground"
            >
              {DEMOS.map((demo) => (
                <option key={demo} value={demo}>
                  {t(`tripAccount.push.demos.${DEMO_KEY[demo]}`)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </section>
  );
}
