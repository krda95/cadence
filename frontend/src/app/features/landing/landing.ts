import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { SiteFooter } from '@shared/components/site-footer/site-footer';
import { Logo } from '@shared/ui/logo/logo';

interface Feature {
  title: string;
  description: string;
}

@Component({
  selector: 'app-landing',
  imports: [RouterLink, Logo, SiteFooter],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
})
export class Landing {
  /**
   * This page is prerendered at build time, where there is no localStorage and so no session.
   * The static HTML is always the signed-out version; the browser swaps in "Open Cadence".
   */
  readonly isLoggedIn = isPlatformBrowser(inject(PLATFORM_ID)) && inject(AuthService).isLoggedIn();

  readonly features: Feature[] = [
    {
      title: 'Daily and weekly goals',
      description:
        'Steps, calories, study time, pages read: set a target for anything you can count, per day or per week.',
    },
    {
      title: 'Log in a tap',
      description:
        'Add progress with quick increments, and fix past days whenever you remember something later.',
    },
    {
      title: 'Or just say it',
      description:
        'Tell the AI assistant "I walked 8,000 steps and ate 2,200 kcal" and it logs both, in English or Polish.',
    },
    {
      title: 'See your consistency',
      description:
        'An activity chart, your full history and a weekly score show how steady you really are, not just how you felt.',
    },
  ];
}
