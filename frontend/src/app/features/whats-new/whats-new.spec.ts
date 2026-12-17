import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from '@core/services/auth.service';
import { OnboardingStatus, UserProfile } from '@models/loginModel';
import { ChangelogRelease } from '@models/whatsNewModel';
import changelog from './changelog.json';
import { shouldShowLatest, sortNewestFirst, WhatsNewService } from './whats-new.service';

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

  it('waits while the wizard is open (rerun from Settings)', () => {
    expect(shouldShowLatest(user('completed', null), 2, true)).toBe(false);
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
