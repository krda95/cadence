import { computed, inject, Injectable } from '@angular/core';

import { AuthService } from '@core/services/auth.service';
import { OnboardingService } from '@features/onboarding/onboarding.service';
import { UserProfile } from '@models/loginModel';
import { ChangelogRelease } from '@models/whatsNewModel';
import changelog from './whats-new.json';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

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

  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/me/whats-new`;

  /** Sorted here so the order in whats-new.json does not matter. */
  readonly releases = sortNewestFirst(changelog);
  readonly latest = this.releases[0];

  readonly isDialogOpen = computed(() =>
    shouldShowLatest(this.auth.currentUser(), this.latest.id, this.onboarding.isOpen()),
  );

  acknowledge(releaseId: number): void {
    if (!this.auth.currentUser()) return;

    this.auth.currentUser.update((user) =>
      user
        ? {
            ...user,
            last_seen_whats_new_release_id: Math.max(
              user.last_seen_whats_new_release_id ?? 0,
              releaseId,
            ),
          }
        : user,
    );

    this.http.patch<void>(this.apiUrl, { release_id: releaseId }).subscribe({
      error: (error) => console.error('Failed to acknowledge release', error),
    });
  }
}
