import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { SwPush } from '@angular/service-worker';
import { Observable, of, Subject, throwError } from 'rxjs';

import { NotificationsApiService } from '@core/api/notifications-api.service';
import { environment } from '../../../environments/environment';
import { PUSH_PLATFORM, PushPlatform } from './push-platform';
import { PushNotificationsService } from './push-notifications.service';

function fakeSubscription(endpoint = 'https://fcm.googleapis.com/fcm/send/x'): PushSubscription {
  return {
    endpoint,
    toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }),
  } as unknown as PushSubscription;
}

const httpError = (status: number) => throwError(() => new HttpErrorResponse({ status }));

describe('PushNotificationsService', () => {
  let permission: NotificationPermission;
  let savedId: string | null;
  let platform: PushPlatform;
  let swPush: {
    isEnabled: boolean;
    subscription: Observable<PushSubscription | null>;
    requestSubscription: ReturnType<typeof vi.fn>;
    unsubscribe: ReturnType<typeof vi.fn>;
    pushSubscriptionChanges: Subject<unknown>;
  };
  let api: {
    registerSubscription: ReturnType<typeof vi.fn>;
    deleteSubscription: ReturnType<typeof vi.fn>;
    deleteSubscriptionWithToken: ReturnType<typeof vi.fn>;
    sendTest: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    permission = 'default';
    savedId = null;
    platform = {
      isBrowser: true,
      hasPushApi: true,
      isIos: false,
      isStandalone: false,
      permission: () => permission,
      getSavedId: () => savedId,
      saveId: vi.fn((id: string | null) => (savedId = id)),
    };
    swPush = {
      isEnabled: true,
      subscription: of(null),
      requestSubscription: vi.fn(),
      unsubscribe: vi.fn(() => Promise.resolve()),
      pushSubscriptionChanges: new Subject(),
    };
    api = {
      registerSubscription: vi.fn(() => of({ id: 'id-1' })),
      deleteSubscription: vi.fn(() => of(undefined)),
      deleteSubscriptionWithToken: vi.fn(() => of(undefined)),
      sendTest: vi.fn(),
    };
  });

  function setup(withSwPush = true): PushNotificationsService {
    TestBed.configureTestingModule({
      providers: [
        { provide: PUSH_PLATFORM, useValue: platform },
        { provide: NotificationsApiService, useValue: api },
        ...(withSwPush ? [{ provide: SwPush, useValue: swPush }] : []),
      ],
    });
    return TestBed.inject(PushNotificationsService);
  }

  it('works without SwPush', async () => {
    const service = setup(false);

    await service.refresh();

    expect(service.status()).toBe('unsupported');
    expect(await service.enable()).toBe('failed');
  });

  it('status is checking until refresh reads the subscription', async () => {
    permission = 'granted';
    swPush.subscription = of(fakeSubscription());
    const service = setup();

    expect(service.status()).toBe('checking');

    await service.refresh();

    expect(service.status()).toBe('enabled');
  });

  it('refresh picks up a revoked permission', async () => {
    permission = 'granted';
    swPush.subscription = of(fakeSubscription());
    const service = setup();
    await service.refresh();

    permission = 'denied';
    await service.refresh();

    expect(service.status()).toBe('denied');
  });

  it('enable subscribes, registers and saves the id', async () => {
    const subscription = fakeSubscription();
    swPush.requestSubscription.mockImplementation(async () => {
      permission = 'granted';
      return subscription;
    });
    const service = setup();

    const result = await service.enable();

    expect(swPush.requestSubscription).toHaveBeenCalledWith({
      serverPublicKey: environment.vapidPublicKey,
    });
    expect(api.registerSubscription).toHaveBeenCalledWith(subscription.toJSON());
    expect(platform.saveId).toHaveBeenCalledWith('id-1');
    expect(result).toBe('enabled');
    expect(service.status()).toBe('enabled');
  });

  it('enable returns denied when permission is refused', async () => {
    swPush.requestSubscription.mockImplementation(async () => {
      permission = 'denied';
      throw new DOMException('denied', 'NotAllowedError');
    });
    const service = setup();

    expect(await service.enable()).toBe('denied');
    expect(api.registerSubscription).not.toHaveBeenCalled();
    expect(service.status()).toBe('denied');
  });

  it('enable returns dismissed when the prompt is closed', async () => {
    swPush.requestSubscription.mockRejectedValue(new DOMException('closed', 'NotAllowedError'));
    const service = setup();

    expect(await service.enable()).toBe('dismissed');
    expect(api.registerSubscription).not.toHaveBeenCalled();
  });

  it('enable returns failed when registration fails', async () => {
    swPush.requestSubscription.mockImplementation(async () => {
      permission = 'granted';
      return fakeSubscription();
    });
    api.registerSubscription.mockReturnValue(httpError(500));
    const service = setup();
    await service.refresh();

    expect(await service.enable()).toBe('failed');
    expect(platform.saveId).not.toHaveBeenCalled();
    // The server does not know this device, so offer "Enable on this device" again.
    expect(service.status()).toBe('available');
  });

  it('sendTest reports the sent count', async () => {
    api.sendTest.mockReturnValue(of({ sent: 2, removed: 0, failed: 0 }));
    const service = setup();

    expect(await service.sendTest()).toEqual({ kind: 'sent', sent: 2 });
  });

  it('sendTest re-syncs on 409', async () => {
    api.sendTest.mockReturnValue(httpError(409));
    const service = setup();
    const syncDevice = vi.spyOn(service, 'syncDevice').mockResolvedValue();

    expect(await service.sendTest()).toEqual({ kind: 'resynced' });
    expect(syncDevice).toHaveBeenCalledTimes(1);
  });

  it('sendTest reports not configured on 503', async () => {
    api.sendTest.mockReturnValue(httpError(503));
    const service = setup();

    expect(await service.sendTest()).toEqual({ kind: 'not-configured' });
  });

  it('sendTest reports other errors as failed', async () => {
    api.sendTest.mockReturnValue(httpError(500));
    const service = setup();

    expect(await service.sendTest()).toEqual({ kind: 'failed' });
  });

  describe('syncDevice', () => {
    it('re-registers an existing subscription and saves the new id', async () => {
      permission = 'granted';
      const subscription = fakeSubscription();
      swPush.subscription = of(subscription);
      api.registerSubscription.mockReturnValue(of({ id: 'id-2' }));
      const service = setup();

      await service.syncDevice();

      expect(api.registerSubscription).toHaveBeenCalledWith(subscription.toJSON());
      expect(savedId).toBe('id-2');
      expect(service.status()).toBe('enabled');
    });

    it('deletes a saved id when the subscription is gone', async () => {
      permission = 'granted';
      savedId = 'old';
      const service = setup();

      await service.syncDevice();

      expect(api.deleteSubscription).toHaveBeenCalledWith('old');
      expect(savedId).toBeNull();
      expect(api.registerSubscription).not.toHaveBeenCalled();
    });

    it('deletes a saved id when permission was revoked', async () => {
      permission = 'denied';
      savedId = 'old';
      swPush.subscription = of(fakeSubscription());
      const service = setup();

      await service.syncDevice();

      expect(api.deleteSubscription).toHaveBeenCalledWith('old');
      expect(api.registerSubscription).not.toHaveBeenCalled();
    });

    it('does nothing when nothing is saved and not subscribed', async () => {
      const service = setup();

      await service.syncDevice();

      expect(api.registerSubscription).not.toHaveBeenCalled();
      expect(api.deleteSubscription).not.toHaveBeenCalled();
    });

    it('swallows API errors', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      permission = 'granted';
      swPush.subscription = of(fakeSubscription());
      api.registerSubscription.mockReturnValue(httpError(500));
      const service = setup();

      await expect(service.syncDevice()).resolves.toBeUndefined();

      savedId = 'old';
      swPush.subscription = of(null);
      api.deleteSubscription.mockReturnValue(httpError(500));

      await expect(service.syncDevice()).resolves.toBeUndefined();
    });
  });

  describe('watchSession', () => {
    function watch(service: PushNotificationsService) {
      const user = signal<{ id: string } | null>(null);
      TestBed.runInInjectionContext(() => service.watchSession(user));
      return user;
    }

    it('syncs once after the user appears, and again after signing in anew', () => {
      const service = setup();
      const syncDevice = vi.spyOn(service, 'syncDevice').mockResolvedValue();
      const user = watch(service);

      TestBed.tick();
      expect(syncDevice).not.toHaveBeenCalled();

      user.set({ id: '1' });
      TestBed.tick();
      expect(syncDevice).toHaveBeenCalledTimes(1);

      user.set({ id: '1' });
      TestBed.tick();
      expect(syncDevice).toHaveBeenCalledTimes(1);

      user.set(null);
      TestBed.tick();
      user.set({ id: '2' });
      TestBed.tick();
      expect(syncDevice).toHaveBeenCalledTimes(2);
    });

    it('does nothing outside the browser', () => {
      platform.isBrowser = false;
      const service = setup();
      const syncDevice = vi.spyOn(service, 'syncDevice').mockResolvedValue();
      const user = watch(service);

      user.set({ id: '1' });
      TestBed.tick();

      expect(syncDevice).not.toHaveBeenCalled();
    });

    it('re-syncs when the browser replaces the subscription while signed in', () => {
      const service = setup();
      const syncDevice = vi.spyOn(service, 'syncDevice').mockResolvedValue();
      const user = watch(service);

      swPush.pushSubscriptionChanges.next({ oldSubscription: null, newSubscription: null });
      expect(syncDevice).not.toHaveBeenCalled();

      user.set({ id: '1' });
      TestBed.tick();
      swPush.pushSubscriptionChanges.next({ oldSubscription: null, newSubscription: null });

      expect(syncDevice).toHaveBeenCalledTimes(2);
    });
  });

  describe('forgetDevice', () => {
    it('deletes with the token, unsubscribes and clears the id', () => {
      savedId = 'id-1';
      const service = setup();

      service.forgetDevice('t0k');

      expect(api.deleteSubscriptionWithToken).toHaveBeenCalledWith('id-1', 't0k');
      expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      expect(savedId).toBeNull();
    });

    it('unsubscribes even when DELETE fails', () => {
      savedId = 'id-1';
      api.deleteSubscriptionWithToken.mockReturnValue(httpError(401));
      const service = setup();

      expect(() => service.forgetDevice('expired')).not.toThrow();
      expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      expect(savedId).toBeNull();
    });

    it('ignores an unsubscribe error', async () => {
      swPush.unsubscribe.mockRejectedValue(new Error('Not subscribed to push notifications.'));
      const service = setup();

      expect(() => service.forgetDevice('t0k')).not.toThrow();
      // Let the rejected promise settle: an unhandled rejection would fail the run.
      await Promise.resolve();
    });

    it('skips DELETE without a saved id or without a token', () => {
      const service = setup();

      service.forgetDevice('t0k');
      savedId = 'id-1';
      service.forgetDevice(null);

      expect(api.deleteSubscriptionWithToken).not.toHaveBeenCalled();
      expect(swPush.unsubscribe).toHaveBeenCalledTimes(2);
    });

    it('does not touch the service worker when it is off', () => {
      swPush.isEnabled = false;
      const service = setup();

      service.forgetDevice('t0k');

      expect(swPush.unsubscribe).not.toHaveBeenCalled();
    });
  });
});
