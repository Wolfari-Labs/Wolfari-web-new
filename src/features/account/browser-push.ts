import type { AccountRepository } from './account-repository';

/**
 * This browser as a push device of the account: the Web Push subscription (service worker
 * `/push-sw.js` + PushManager) whose JSON is registered through `POST /me/devices` (platform WEB).
 *
 * Needs the public VAPID key in `VITE_WEB_PUSH_PUBLIC_KEY`. The permission prompt may only run
 * from a click; nothing here asks on its own.
 */
export interface BrowserPushAdapter {
  /** False when this build has no public key, so nothing can be subscribed. */
  readonly configured: boolean;
  /** Secure context with Notification, service workers and PushManager. */
  supported(): Promise<boolean>;
  permission(): NotificationPermission;
  /** Shows the browser's prompt; call it straight from a click handler. */
  requestPermission(): Promise<NotificationPermission>;
  /** Subscribes (or reuses the subscription) and returns the token to register. */
  token(): Promise<string>;
  /** Unsubscribes and removes the worker; the site permission itself stays as the person set it. */
  revoke(): Promise<void>;
}

const WORKER = '/push-sw.js';
/** A scope with no pages under it: the worker only handles push, it never controls the app. */
const SCOPE = '/push/';

function publicKey(): string | null {
  const value: unknown = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY;
  return typeof value === 'string' && /^[A-Za-z0-9_-]{40,}$/.test(value.trim())
    ? value.trim()
    : null;
}

function keyBytes(base64url: string) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

/** PushManager.subscribe needs an active worker; a fresh registration is still installing. */
async function activated(registration: ServiceWorkerRegistration) {
  if (registration.active) return;
  const worker = registration.installing ?? registration.waiting;
  if (!worker) throw new Error('Push worker missing');
  await new Promise<void>((resolve, reject) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve();
      if (worker.state === 'redundant') reject(new Error('Push worker failed to install'));
    });
  });
}

export function createWebPushAdapter(key = publicKey()): BrowserPushAdapter {
  return {
    configured: key !== null,
    async supported() {
      return (
        typeof window !== 'undefined' &&
        window.isSecureContext === true &&
        'Notification' in window &&
        'serviceWorker' in navigator &&
        'PushManager' in window
      );
    },
    permission() {
      return typeof Notification === 'undefined' ? 'denied' : Notification.permission;
    },
    requestPermission() {
      return Notification.requestPermission();
    },
    async token() {
      if (!key) throw new Error('Push is not configured');
      const registration = await navigator.serviceWorker.register(WORKER, { scope: SCOPE });
      await activated(registration);
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(key),
        }));
      return JSON.stringify(subscription.toJSON());
    },
    async revoke() {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
      const registration = await navigator.serviceWorker.getRegistration(SCOPE);
      if (!registration) return;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription && !(await subscription.unsubscribe()))
        throw new Error('Could not unsubscribe');
      await registration.unregister();
    },
  };
}

/** What the offline demo browser does, switchable from the settings page in mock mode. */
export type PushDemo = 'ask' | 'denied' | 'unsupported' | 'missing-config';

export interface MockPushAdapter extends BrowserPushAdapter {
  readonly demo: PushDemo;
  setDemo(demo: PushDemo): void;
}

export function isMockPush(adapter: BrowserPushAdapter): adapter is MockPushAdapter {
  return 'setDemo' in adapter;
}

/** Offline browser: answers the prompt with `answer` and hands out a made-up subscription. */
export function createMockPushAdapter(
  options: { demo?: PushDemo; answer?: NotificationPermission } = {},
): MockPushAdapter {
  let demo: PushDemo = options.demo ?? 'ask';
  let permission: NotificationPermission = demo === 'denied' ? 'denied' : 'default';
  let counter = 0;
  return {
    get configured() {
      return demo !== 'missing-config';
    },
    get demo() {
      return demo;
    },
    setDemo(next) {
      demo = next;
      permission = next === 'denied' ? 'denied' : 'default';
    },
    async supported() {
      return demo !== 'unsupported';
    },
    permission() {
      return permission;
    },
    async requestPermission() {
      if (permission === 'default') permission = options.answer ?? 'granted';
      return permission;
    },
    async token() {
      if (permission !== 'granted') throw new Error('Permission not granted');
      counter += 1;
      return `{"endpoint":"https://push.example.invalid/mock-${counter}","keys":{"p256dh":"mock","auth":"mock"}}`;
    },
    async revoke() {
      // Nothing to undo offline; the site permission stays as it was, like a real browser.
    },
  };
}

const KEY = 'wolfari.browserPush.v1';
/** Which account this browser is registered for, and the device id the server gave it. */
export interface SavedPush {
  userId: string;
  deviceId: string;
}

export function readSavedPush(): SavedPush | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (
      typeof value === 'object' &&
      value !== null &&
      'userId' in value &&
      'deviceId' in value &&
      typeof value.userId === 'string' &&
      typeof value.deviceId === 'string'
    )
      return { userId: value.userId, deviceId: value.deviceId };
  } catch {
    // Unreadable: treated as not registered.
  }
  return null;
}

export function writeSavedPush(saved: SavedPush | null) {
  try {
    if (saved) localStorage.setItem(KEY, JSON.stringify(saved));
    else localStorage.removeItem(KEY);
  } catch {
    // Without storage the registration stays on the server; this browser just forgets it.
  }
}

/**
 * On logging out: if this browser is registered for the person leaving, remove the device from
 * their account and drop the subscription. Bounded, so an offline server cannot hold up logout.
 */
export async function forgetBrowserPush(
  account: Pick<AccountRepository, 'removeDevice' | 'browserPush'>,
  userId: string | undefined,
) {
  const saved = readSavedPush();
  if (!saved || saved.userId !== userId) return;
  writeSavedPush(null);
  const work = Promise.allSettled([
    account.removeDevice(saved.deviceId),
    account.browserPush.revoke(),
  ]);
  await Promise.race([work, new Promise((resolve) => window.setTimeout(resolve, 5000))]);
}
