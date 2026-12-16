import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from '@core/services/auth.service';
import { OnboardingStatus, UserProfile } from '@models/loginModel';
import { OnboardingService } from './onboarding.service';

describe('OnboardingService', () => {
  let auth: AuthService;
  let service: OnboardingService;

  function signIn(onboarding_status: OnboardingStatus | null): void {
    auth.currentUser.set({
      id: '1',
      email: 'a@b.c',
      has_password: true,
      profileInitial: 'A',
      onboarding_status,
    } as UserProfile);
    TestBed.tick();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    service = TestBed.inject(OnboardingService);
  });

  it('opens the wizard for a new account', () => {
    signIn('pending');

    expect(service.isOpen()).toBe(true);
  });

  it.each([null, 'completed', 'dismissed'] as const)(
    'does not open the wizard when the status is %s',
    (status) => {
      signIn(status);

      expect(service.isOpen()).toBe(false);
    },
  );

  it('does not reopen once the status moves on from pending', () => {
    signIn('pending');
    service.close();

    auth.currentUser.update((user) => (user ? { ...user, onboarding_status: 'dismissed' } : user));
    TestBed.tick();

    expect(service.isOpen()).toBe(false);
  });

  it('opens on demand for any account', () => {
    signIn(null);

    service.open();

    expect(service.isOpen()).toBe(true);
  });

  it('shows the Today hint until it is dismissed', () => {
    service.showHintOnToday();
    expect(service.showTodayHint()).toBe(true);

    service.dismissTodayHint();
    expect(service.showTodayHint()).toBe(false);
  });
});
