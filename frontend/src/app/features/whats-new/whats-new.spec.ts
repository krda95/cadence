import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from '@core/services/auth.service';
import { OnboardingStatus, UserProfile } from '@models/loginModel';
import { ChangelogRelease } from '@models/whatsNewModel';
import changelog from './whats-new.json';
import {
  newAccountFinishedFirstRun,
  shouldShowLatest,
  sortNewestFirst,
  WhatsNewService,
} from './whats-new.service';
import { HttpTestingController } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';

function user(
  onboarding_status: OnboardingStatus | null,
  last_seen_whats_new_release_id: number | null,
): UserProfile {
  return {
    id: '1',
    email: 'a@b.c',
    has_password: true,
    profileInitial: 'A',
    onboarding_status,
    last_seen_whats_new_release_id,
  };
}

function release(id: number): ChangelogRelease {
  return { id, date: '2026-12-17', title: `Release ${id}`, description: 'Text' };
}

describe('changelog.json', () => {
  it('has valid entries', () => {
    expect(changelog.length).toBeGreaterThan(0);

    const ids = changelog.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const entry of changelog) {
      expect(Number.isInteger(entry.id) && entry.id > 0).toBe(true);
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(entry.date))).toBe(false);
      expect(entry.title.trim()).not.toBe('');
      expect(entry.description.trim()).not.toBe('');
    }
  });
});

describe('sortNewestFirst', () => {
  it('orders by id descending regardless of file order', () => {
    const sorted = sortNewestFirst([release(1), release(3), release(2)]);

    expect(sorted.map((entry) => entry.id)).toEqual([3, 2, 1]);
  });
});

describe('shouldShowLatest', () => {
  it.each([
    ['never acknowledged', null, true],
    ['an older release acknowledged', 1, true],
    ['this release acknowledged', 2, false],
    ['a newer release acknowledged on another device', 3, false],
  ] as const)('with %s → %s', (_, lastSeen, expected) => {
    expect(shouldShowLatest(user(null, lastSeen), 2, false)).toBe(expected);
  });

  it('waits while onboarding is pending, even before the wizard opens', () => {
    expect(shouldShowLatest(user('pending', null), 2, false)).toBe(false);
  });

  it('waits while the wizard is open (rerun from Settings', () => {
    expect(shouldShowLatest(user('completed', null), 2, true)).toBe(false);
  });

  it('show whats-new if user dismissed onboarding wizard', () => {
    expect(shouldShowLatest(user('dismissed', null), 2, false)).toBe(true);
  });

  it('dont show whats-new if user dismissed onboarding wizard and have same version', () => {
    expect(shouldShowLatest(user('dismissed', 2), 2, false)).toBe(false);
  });

  it('show whats-new if user dismissed onboarding wizard and have old version', () => {
    expect(shouldShowLatest(user('dismissed', 2), 3, false)).toBe(true);
  });

  it('dont show whats-new if user hasnt ever seen onboarding wizard but have open onboarding', () => {
    expect(shouldShowLatest(user(null, 2), 3, true)).toBe(false);
  });

  it('show whats-new if user hasnt ever seen onboarding wizard but dont have open onboarding', () => {
    expect(shouldShowLatest(user(null, 2), 3, false)).toBe(true);
  });

  it('stays hidden until the profile is loaded', () => {
    expect(shouldShowLatest(null, 2, false)).toBe(false);
  });
});

describe('WhatsNewService', () => {
  let auth: AuthService;
  let service: WhatsNewService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    service = TestBed.inject(WhatsNewService);
  });

  it('exposes releases newest first and the latest one', () => {
    expect(service.releases[0]).toBe(service.latest);
    expect(service.latest.id).toBe(Math.max(...changelog.map((entry) => entry.id)));
  });

  it('opens the dialog for an existing user who has not seen the latest release', () => {
    auth.currentUser.set(user(null, null));
    TestBed.tick();

    expect(service.isDialogOpen()).toBe(true);
  });

  it('does not open the dialog for a new account in onboarding', () => {
    auth.currentUser.set(user('pending', null));
    TestBed.tick();

    expect(service.isDialogOpen()).toBe(false);
  });
});

describe('WhatsNewService.acknowledge', () => {
  let auth: AuthService;
  let service: WhatsNewService;
  let http: HttpTestingController;

  const url = `${environment.apiUrl}/me/whats-new`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    service = TestBed.inject(WhatsNewService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('updates the cached profile and sends PATCH with the release id', () => {
    auth.currentUser.set(user(null, null));

    service.acknowledge(2);

    expect(auth.currentUser()?.last_seen_whats_new_release_id).toBe(2);
    const req = http.expectOne(url);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ release_id: 2 });
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('never lowers the cached value', () => {
    auth.currentUser.set(user(null, 5));

    service.acknowledge(3);

    expect(auth.currentUser()?.last_seen_whats_new_release_id).toBe(5);
    http.expectOne(url).flush(null, { status: 204, statusText: 'No Content' });
  });

  it('keeps the dialog closed for this session when the request fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    auth.currentUser.set(user(null, null));
    expect(service.isDialogOpen()).toBe(true);

    service.acknowledge(service.latest.id);
    http.expectOne(url).flush(null, { status: 500, statusText: 'Server Error' });

    expect(service.isDialogOpen()).toBe(false);
  });

  it('does nothing without a signed-in user', () => {
    service.acknowledge(1);

    expect(auth.currentUser()).toBeNull();
    http.expectNone(url);
  });
});

describe('WhatsNewService: first onboarding run', () => {
  let auth: AuthService;
  let service: WhatsNewService;
  let http: HttpTestingController;

  const url = `${environment.apiUrl}/me/whats-new`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    service = TestBed.inject(WhatsNewService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function finishOnboarding(status: 'completed' | 'dismissed'): void {
    auth.currentUser.update((u) => (u ? { ...u, onboarding_status: status } : u));
    TestBed.tick();
  }

  it.each(['completed', 'dismissed'] as const)(
    'acknowledges the latest release when onboarding goes from pending to %s',
    (status) => {
      auth.currentUser.set(user('pending', null));
      TestBed.tick();

      finishOnboarding(status);

      expect(http.expectOne(url).request.body).toEqual({ release_id: service.latest.id });
      expect(service.isDialogOpen()).toBe(false);
    },
  );

  it('does not acknowledge on a rerun from Settings', () => {
    auth.currentUser.set(user('completed', null));
    TestBed.tick();

    finishOnboarding('dismissed');

    http.expectNone(url);
    expect(service.isDialogOpen()).toBe(true);
  });

  it('does not carry pending over to the next signed-in account', () => {
    auth.currentUser.set(user('pending', null));
    TestBed.tick();
    auth.currentUser.set(null);
    TestBed.tick();

    auth.currentUser.set(user('completed', null));
    TestBed.tick();

    http.expectNone(url);
  });
});

describe('newAccountFinishedFirstRun', () => {
  it.each([
    ['pending', 'completed', true],
    ['pending', 'dismissed', true],
    ['pending', 'pending', false],
    ['pending', null, false],
    ['completed', 'dismissed', false],
    [null, 'completed', false],
  ] as const)('%s → %s gives %s', (previous, current, expected) => {
    expect(newAccountFinishedFirstRun(previous, current)).toBe(expected);
  });
});
