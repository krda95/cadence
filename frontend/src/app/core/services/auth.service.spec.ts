import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from './auth.service';
import { PushNotificationsService } from './push-notifications.service';
import { UserProfile } from '@models/loginModel';
import { environment } from '../../../environments/environment';

describe('AuthService.setOnboardingStatus', () => {
  let service: AuthService;
  let http: HttpTestingController;

  const url = `${environment.apiUrl}/me/onboarding`;
  const user: UserProfile = {
    id: '1',
    email: 'a@b.c',
    has_password: true,
    profileInitial: 'A',
    onboarding_status: 'pending',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    service.currentUser.set(user);
  });

  afterEach(() => http.verify());

  it('sends PATCH with the status', () => {
    service.setOnboardingStatus('completed');

    const req = http.expectOne(url);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ status: 'completed' });
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('updates the cached profile before the server answers', () => {
    service.setOnboardingStatus('dismissed');

    expect(service.currentUser()?.onboarding_status).toBe('dismissed');
    http.expectOne(url).flush(null, { status: 204, statusText: 'No Content' });
  });

  it('keeps the local status and does not throw when the server fails', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    service.setOnboardingStatus('dismissed');
    http.expectOne(url).flush(null, { status: 500, statusText: 'Server Error' });

    expect(service.currentUser()?.onboarding_status).toBe('dismissed');
    expect(consoleError).toHaveBeenCalled();
  });
});

describe('AuthService sign-out', () => {
  let tokenAtForget: string | null | undefined;
  const forgetDevice = vi.fn((token: string | null) => {
    // Read storage at call time: the device must be forgotten before the session is cleared.
    tokenAtForget = localStorage.getItem('access_token');
    return token;
  });

  beforeEach(() => {
    forgetDevice.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PushNotificationsService, useValue: { forgetDevice } },
      ],
    });
    localStorage.setItem('access_token', 'acc');
    localStorage.setItem('refresh_token', 'ref');
  });

  it('signOut forgets this device with the current token before clearing the session', () => {
    TestBed.inject(AuthService).signOut();

    expect(forgetDevice).toHaveBeenCalledWith('acc');
    expect(tokenAtForget).toBe('acc');
    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
  });

  it('logout clears the session but keeps this device subscribed', () => {
    // Forced logout (e.g. refresh failed): after signing in again, reminders keep coming.
    TestBed.inject(AuthService).logout();

    expect(forgetDevice).not.toHaveBeenCalled();
    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
  });
});
