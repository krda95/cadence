import { DOCUMENT, inject, InjectionToken, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** What this device can do with push, as shown in Settings → Notifications. */
export type DeviceStatus =
  | 'checking'
  | 'unsupported'
  | 'ios-install'
  | 'denied'
  | 'enabled'
  | 'available';

/**
 * Everything the push code reads from the browser, behind a token so tests can fake it and
 * prerendering (no window) gets safe defaults.
 */
export interface PushPlatform {
  isBrowser: boolean;
  hasPushApi: boolean;
  isIos: boolean;
  /** Opened from the Home Screen / installed, not in a browser tab. */
  isStandalone: boolean;
  permission(): NotificationPermission;
  getSavedId(): string | null;
  /** `null` forgets the id. */
  saveId(id: string | null): void;
}

const SUBSCRIPTION_ID_KEY = 'cadence.pushSubscriptionId';

const SERVER_PLATFORM: PushPlatform = {
  isBrowser: false,
  hasPushApi: false,
  isIos: false,
  isStandalone: false,
  permission: () => 'default',
  getSavedId: () => null,
  saveId: () => {},
};

export const PUSH_PLATFORM = new InjectionToken<PushPlatform>('PUSH_PLATFORM', {
  providedIn: 'root',
  factory: () => {
    const window = inject(DOCUMENT).defaultView;

    if (!isPlatformBrowser(inject(PLATFORM_ID)) || !window) {
      return SERVER_PLATFORM;
    }

    const { navigator } = window;
    const hasPushApi = 'Notification' in window && 'PushManager' in window;

    return {
      isBrowser: true,
      hasPushApi,
      isIos: detectIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
      isStandalone:
        window.matchMedia?.('(display-mode: standalone)').matches === true ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
      permission: () => (hasPushApi ? window.Notification.permission : 'default'),
      // Storage can throw (e.g. blocked cookies); a missing id only skips a cleanup.
      getSavedId: () => {
        try {
          return window.localStorage.getItem(SUBSCRIPTION_ID_KEY);
        } catch {
          return null;
        }
      },
      saveId: (id) => {
        try {
          if (id === null) {
            window.localStorage.removeItem(SUBSCRIPTION_ID_KEY);
          } else {
            window.localStorage.setItem(SUBSCRIPTION_ID_KEY, id);
          }
        } catch {
          // See getSavedId.
        }
      },
    };
  },
});

/** iPhone/iPod/iPad, including iPadOS, which reports itself as a Mac but has a touch screen. */
export function detectIos(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) {
    return true;
  }

  return platform === 'MacIntel' && maxTouchPoints > 1;
}

export function resolveDeviceStatus(input: {
  swEnabled: boolean;
  platform: Pick<PushPlatform, 'isBrowser' | 'hasPushApi' | 'isIos' | 'isStandalone'>;
  permission: NotificationPermission;
  /** `undefined` until the service worker has told us. */
  subscription: PushSubscription | null | undefined;
}): DeviceStatus {
  const { swEnabled, platform, permission, subscription } = input;

  // Before "unsupported": Safari on iOS has no PushManager outside an installed app.
  if (platform.isIos && !platform.isStandalone) {
    return 'ios-install';
  }

  if (!platform.isBrowser || !swEnabled || !platform.hasPushApi) {
    return 'unsupported';
  }

  if (permission === 'denied') {
    return 'denied';
  }

  if (subscription === undefined) {
    return 'checking';
  }

  return permission === 'granted' && subscription ? 'enabled' : 'available';
}
