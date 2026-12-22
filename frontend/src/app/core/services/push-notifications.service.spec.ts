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
});
