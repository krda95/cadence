import { HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, Signal, signal, untracked } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';

import { NotificationsApiService } from '@core/api/notifications-api.service';
import { environment } from '../../../environments/environment';
import { DeviceStatus, PUSH_PLATFORM, resolveDeviceStatus } from './push-platform';

export type EnableResult = 'enabled' | 'denied' | 'dismissed' | 'failed';

export type TestOutcome =
  | { kind: 'sent'; sent: number }
  | { kind: 'resynced' }
  | { kind: 'not-configured' }
  | { kind: 'failed' };

/**
 * Push on this device: its status, asking for permission, registering it with the API.
 * Must not inject AuthService: AuthService.signOut() calls into this service.
 */
@Injectable({ providedIn: 'root' })
export class PushNotificationsService {
  /** Only provided by provideServiceWorker; missing in unit tests that do not need it. */
  private readonly swPush = inject(SwPush, { optional: true });
  private readonly api = inject(NotificationsApiService);
  private readonly platform = inject(PUSH_PLATFORM);

  private readonly permission = signal(this.platform.permission());
  /** `undefined` until the service worker has told us whether this device is subscribed. */
  private readonly subscription = signal<PushSubscription | null | undefined>(undefined);

  readonly status = computed<DeviceStatus>(() =>
    resolveDeviceStatus({
      swEnabled: this.swPush?.isEnabled ?? false,
      platform: this.platform,
      permission: this.permission(),
      subscription: this.subscription(),
    }),
  );

  /** Re-reads permission and subscription, e.g. after the user changed browser settings. */
  async refresh(): Promise<void> {
    this.permission.set(this.platform.permission());

    if (!this.swPush?.isEnabled) {
      this.subscription.set(null);
      return;
    }

    this.subscription.set(await firstValueFrom(this.swPush.subscription));
  }

  /**
   * Asks for permission (call only from a tap: iOS requires it) and registers this device.
   * Does not change the daily reminder preference.
   */
  async enable(): Promise<EnableResult> {
    if (!this.swPush?.isEnabled) {
      return 'failed';
    }

    let subscription: PushSubscription;
    try {
      subscription = await this.swPush.requestSubscription({
        serverPublicKey: environment.vapidPublicKey,
      });
    } catch {
      const permission = this.platform.permission();
      this.permission.set(permission);

      if (permission === 'denied') return 'denied';
      if (permission === 'default') return 'dismissed';
      return 'failed';
    }

    this.permission.set(this.platform.permission());

    try {
      await this.register(subscription);
    } catch {
      // The browser is subscribed but the server does not know: keep offering "Enable".
      return 'failed';
    }

    this.subscription.set(subscription);
    return 'enabled';
  }

  async sendTest(): Promise<TestOutcome> {
    try {
      const result = await firstValueFrom(this.api.sendTest());
      return { kind: 'sent', sent: result.sent };
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 409) {
        // The server has no device for us: our registration is out of sync.
        await this.syncDevice();
        return { kind: 'resynced' };
      }

      if (error instanceof HttpErrorResponse && error.status === 503) {
        return { kind: 'not-configured' };
      }

      return { kind: 'failed' };
    }
  }

  /**
   * Brings the server in line with this browser: re-posts a live subscription (refreshes the
   * timezone and moves ownership to the signed-in user), or removes the saved one if the browser
   * lost it or permission was revoked. Never throws.
   */
  async syncDevice(): Promise<void> {
    try {
      await this.refresh();

      const subscription = this.subscription();
      if (this.permission() === 'granted' && subscription) {
        await this.register(subscription);
        return;
      }

      const savedId = this.platform.getSavedId();
      if (savedId) {
        this.platform.saveId(null);
        await firstValueFrom(this.api.deleteSubscription(savedId));
      }
    } catch (error) {
      console.warn('Push device sync failed', error);
    }
  }

  /**
   * Syncs this device each time someone signs in (once `/me` succeeded, so the API is awake), and
   * when the browser replaces the subscription while the app is open. Call from an injection
   * context, once.
   */
  watchSession(user: Signal<unknown | null>): void {
    if (!this.platform.isBrowser) {
      return;
    }

    let signedIn = false;

    effect(() => {
      const isSignedIn = user() !== null;
      if (isSignedIn && !signedIn) {
        untracked(() => void this.syncDevice());
      }
      signedIn = isSignedIn;
    });

    // The event's subscriptions do not survive postMessage reliably, so read the current one.
    this.swPush?.pushSubscriptionChanges.subscribe(() => {
      if (signedIn) {
        void this.syncDevice();
      }
    });
  }

  /**
   * Logout: stop this device from getting the previous user's reminders. Synchronous and
   * fire-and-forget; the DELETE carries the token explicitly because the session is about to go.
   * Even if the DELETE fails, unsubscribing kills the endpoint and the sender drops it on 404/410.
   */
  forgetDevice(accessToken: string | null): void {
    const savedId = this.platform.getSavedId();
    if (savedId && accessToken) {
      this.api.deleteSubscriptionWithToken(savedId, accessToken).subscribe({ error: () => {} });
    }

    this.platform.saveId(null);
    this.subscription.set(null);

    if (this.swPush?.isEnabled) {
      // Rejects when there was no subscription; nothing to do then.
      this.swPush.unsubscribe().catch(() => {});
    }
  }

  private async register(subscription: PushSubscription): Promise<void> {
    const { id } = await firstValueFrom(this.api.registerSubscription(subscription.toJSON()));
    this.platform.saveId(id);
  }
}
