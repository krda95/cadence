import { effect, inject, Injectable, signal, untracked } from '@angular/core';

import { AuthService } from '@core/services/auth.service';

/** Opens the setup wizard and carries the one-time hint shown on Today after it succeeds. */
@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private readonly auth = inject(AuthService);

  private readonly openState = signal(false);
  private readonly todayHintState = signal(false);

  readonly isOpen = this.openState.asReadonly();
  readonly showTodayHint = this.todayHintState.asReadonly();

  constructor() {
    // New accounts start as 'pending'. Finishing or dismissing the wizard changes the
    // cached status first, so this does not fire again in the same session.
    effect(() => {
      if (this.auth.currentUser()?.onboarding_status === 'pending') {
        untracked(() => this.open());
      }
    });
  }

  open(): void {
    this.openState.set(true);
  }

  close(): void {
    this.openState.set(false);
  }

  showHintOnToday(): void {
    this.todayHintState.set(true);
  }

  dismissTodayHint(): void {
    this.todayHintState.set(false);
  }
}
