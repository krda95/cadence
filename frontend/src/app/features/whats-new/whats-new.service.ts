import { computed, inject, Injectable } from '@angular/core';

import { AuthService } from '@core/services/auth.service';
import { OnboardingService } from '@features/onboarding/onboarding.service';
import { UserProfile } from '@models/loginModel';
import { ChangelogRelease } from '@models/whatsNewModel';
import changelog from './changelog.json';

export function sortNewestFirst(releases: readonly ChangelogRelease[]): ChangelogRelease[] {
  return [...releases].sort((a, b) => b.id - a.id);
}

export function shouldShowLatest(
  user: UserProfile | null,
  latestId: number,
  onboardingOpen: boolean,
): boolean {
  if (!user || onboardingOpen || user.onboarding_status === 'pending') {
    return false;
  }

  const lastSeen = user.last_seen_whats_new_release_id ?? null;

  return lastSeen === null || latestId > lastSeen;
}

@Injectable({ providedIn: 'root' })
export class WhatsNewService {
  private readonly auth = inject(AuthService);
  private readonly onboarding = inject(OnboardingService);

  /** Sorted here so the order in changelog.json does not matter. */
  readonly releases = sortNewestFirst(changelog);
  readonly latest = this.releases[0];

  readonly isDialogOpen = computed(() =>
    shouldShowLatest(this.auth.currentUser(), this.latest.id, this.onboarding.isOpen()),
  );
}
