import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { NotificationsApiService } from './notifications-api.service';
import { environment } from '../../../environments/environment';

describe('NotificationsApiService', () => {
  let service: NotificationsApiService;
  let http: HttpTestingController;

  const base = `${environment.apiUrl}/notifications`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(NotificationsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getPreferences sends GET to /notifications/preferences', () => {
    service.getPreferences().subscribe();

    const req = http.expectOne(`${base}/preferences`);
    expect(req.request.method).toBe('GET');
    req.flush({ daily_reminder_enabled: false, reminder_time: '20:00', timezone: null });
  });

  it('updatePreferences sends PATCH with only the given fields', () => {
    service.updatePreferences({ reminder_time: '07:30' }).subscribe();

    const req = http.expectOne(`${base}/preferences`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ reminder_time: '07:30' });
    req.flush({ daily_reminder_enabled: true, reminder_time: '07:30', timezone: 'Europe/Warsaw' });
  });

  it('registerSubscription posts the subscription JSON', () => {
    const subscription: PushSubscriptionJSON = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      expirationTime: null,
      keys: { p256dh: 'p', auth: 'a' },
    };

    service.registerSubscription(subscription).subscribe();

    const req = http.expectOne(`${base}/subscriptions`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(subscription);
    req.flush({ id: 'id-1' }, { status: 201, statusText: 'Created' });
  });

  it('deleteSubscription sends DELETE to /notifications/subscriptions/abc', () => {
    service.deleteSubscription('abc').subscribe();

    const req = http.expectOne(`${base}/subscriptions/abc`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('deleteSubscriptionWithToken sets the given bearer token', () => {
    service.deleteSubscriptionWithToken('abc', 't0k').subscribe();

    const req = http.expectOne(`${base}/subscriptions/abc`);
    expect(req.request.method).toBe('DELETE');
    expect(req.request.headers.get('Authorization')).toBe('Bearer t0k');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('sendTest posts to /notifications/test', () => {
    let result: unknown;
    service.sendTest().subscribe((value) => (result = value));

    const req = http.expectOne(`${base}/test`);
    expect(req.request.method).toBe('POST');
    req.flush({ sent: 1, removed: 0, failed: 0 });
    expect(result).toEqual({ sent: 1, removed: 0, failed: 0 });
  });
});
