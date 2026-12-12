import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toaster';
import { useSession } from '@/features/auth/session';

/** How often an open tab looks for a newer build (also on returning to the tab). */
const VERSION_CHECK_MS = 10 * 60_000;

/** The entry script of a build, as named in its index.html (`/assets/index-<hash>.js`). */
function entryScript(html: string) {
  return /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html)?.[1] ?? null;
}

/** Whether a newer build than the one running has been deployed. Off in development. */
function useNewVersion() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const running = entryScript(document.documentElement.outerHTML);
    if (!running) return;
    let stopped = false;
    async function check() {
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const response = await fetch('/', { cache: 'no-store' });
        if (!response.ok) return;
        const latest = entryScript(await response.text());
        if (latest && latest !== running) setAvailable(true);
      } catch {
        // Offline or blocked: try again later.
      }
    }
    const timer = window.setInterval(() => void check(), VERSION_CHECK_MS);
    const onVisible = () => void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return [available, () => setAvailable(false)] as const;
}

/** Tracks the connection; coming back online is confirmed with a short toast. */
function useOffline() {
  const { t } = useTranslation();
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const down = () => setOffline(true);
    const up = () => {
      setOffline(false);
      toast({ title: t('system.offline.back'), tone: 'success', variant: 'pill' });
    };
    window.addEventListener('offline', down);
    window.addEventListener('online', up);
    return () => {
      window.removeEventListener('offline', down);
      window.removeEventListener('online', up);
    };
  }, [t]);
  return [offline, () => setOffline(false)] as const;
}

/** App-wide notices: the session ended, the connection dropped, a new version is out. */
export function SystemDialogs() {
  const { t } = useTranslation();
  const session = useSession();
  const [offline, dismissOffline] = useOffline();
  const [update, dismissUpdate] = useNewVersion();

  if (session.expired)
    return (
      <Dialog open onOpenChange={(open) => !open && session.dismissExpired()}>
        <DialogContent
          title={t('system.expired.title')}
          description={t('system.expired.body')}
          badge={{ icon: 'clock', tone: 'warning' }}
        >
          <DialogActions>
            <Button onClick={session.dismissExpired}>{t('system.expired.action')}</Button>
          </DialogActions>
        </DialogContent>
      </Dialog>
    );

  if (offline)
    return (
      <Dialog open onOpenChange={(open) => !open && dismissOffline()}>
        <DialogContent
          title={t('system.offline.title')}
          description={t('system.offline.body')}
          badge={{ icon: 'offline', tone: 'danger' }}
        >
          <DialogActions>
            <Button onClick={dismissOffline}>{t('system.offline.action')}</Button>
          </DialogActions>
        </DialogContent>
      </Dialog>
    );

  if (update)
    return (
      <Dialog open onOpenChange={(open) => !open && dismissUpdate()}>
        <DialogContent
          title={t('system.update.title')}
          description={t('system.update.body')}
          badge={{ icon: 'sync', tone: 'primary' }}
        >
          <DialogActions>
            <Button variant="outline" onClick={dismissUpdate}>
              {t('system.update.later')}
            </Button>
            <Button onClick={() => window.location.reload()}>{t('system.update.reload')}</Button>
          </DialogActions>
        </DialogContent>
      </Dialog>
    );

  return null;
}
