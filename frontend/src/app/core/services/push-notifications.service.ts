import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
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
 * Must not inject AuthService: AuthService.logout() calls into this service.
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

  /** Re-registers this device with the API. Filled in by the start-up sync task. */
  async syncDevice(): Promise<void> {}

  private async register(subscription: PushSubscription): Promise<void> {
    const { id } = await firstValueFrom(this.api.registerSubscription(subscription.toJSON()));
    this.platform.saveId(id);
  }
}
