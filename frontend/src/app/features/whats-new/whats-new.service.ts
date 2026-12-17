import { computed, effect, inject, Injectable, untracked } from '@angular/core';

import { AuthService } from '@core/services/auth.service';
import { OnboardingService } from '@features/onboarding/onboarding.service';
import { OnboardingStatus, UserProfile } from '@models/loginModel';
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

/** True only at the moment a new account leaves the wizard for the first time. */
export function newAccountFinishedFirstRun(
  previous: OnboardingStatus | null | undefined,
  current: OnboardingStatus | null | undefined,
): boolean {
  // Only a new account starts as 'pending'; a rerun from Settings starts as completed/dismissed.
  if (previous !== 'pending') return false;

  // Signed out (no user) is not the end of onboarding.
  if (current == null) return false;

  // Still in the wizard.
  if (current === 'pending') return false;

  return true;
}

@Injectable({ providedIn: 'root' })
export class WhatsNewService {
  private readonly auth = inject(AuthService);
  private readonly onboarding = inject(OnboardingService);

  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/me/whats-new`;
  private previousOnboardingStatus?: OnboardingStatus | null = null;

  /** Sorted here so the order in whats-new.json does not matter. */
  readonly releases = sortNewestFirst(changelog);
  readonly latest = this.releases[0];

  readonly isDialogOpen = computed(() =>
    shouldShowLatest(this.auth.currentUser(), this.latest.id, this.onboarding.isOpen()),
  );

  constructor() {
    // A new account has just seen what the current release is about in the wizard,
    // so the release is acknowledged here and the dialog does not follow the wizard.
    effect(() => {
      const status = this.auth.currentUser()?.onboarding_status;
      if (newAccountFinishedFirstRun(this.previousOnboardingStatus, status)) {
        untracked(() => this.acknowledge(this.latest.id));
      }

      this.previousOnboardingStatus = status;
    });
  }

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
