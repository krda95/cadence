import { Component, inject, signal } from '@angular/core';

import { LucideArrowRight, LucidePencil, LucideSparkles } from '@lucide/angular';

import { AuthService } from '@core/services/auth.service';
import { scoreBandRanges } from '@shared/utils/score-band';

import { AvatarEditor } from './avatar-editor/avatar-editor';
import { RouterLink } from '@angular/router';
import { ChangePassword } from './change-password/change-password';
import { DeleteAccount } from './delete-account/delete-account';
import { OnboardingService } from '@features/onboarding/onboarding.service';

@Component({
  selector: 'app-settings',
  imports: [
    AvatarEditor,
    ChangePassword,
    LucideArrowRight,
    LucideSparkles,
    LucidePencil,
    RouterLink,
    DeleteAccount,
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
})
export class Settings {
  readonly currentUser = inject(AuthService).currentUser;
  readonly thresholds = scoreBandRanges();
  readonly onboarding = inject(OnboardingService);

  readonly isAvatarEditorOpen = signal(false);

  // Remember which url finished (or failed) loading, so a new avatar starts from the
  // skeleton again without an effect resetting a flag.
  readonly loadedAvatarUrl = signal<string | null>(null);
  readonly failedAvatarUrl = signal<string | null>(null);

  /** The url to render, or null when there is none or it failed, so we fall back to the initial. */
  hasAvatarImage(url: string | null | undefined): string | null {
    return url && url !== this.failedAvatarUrl() ? url : null;
  }

  isAvatarLoaded(url: string): boolean {
    return this.loadedAvatarUrl() === url;
  }
}
