import { Component, ElementRef, ViewEncapsulation, inject, input, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { Logo } from '@shared/ui/logo/logo';

@Component({
  selector: 'app-legal-layout',
  imports: [RouterLink, RouterLinkActive, Logo],
  templateUrl: './legal-layout.html',
  styleUrl: './legal-layout.scss',
  // Projected content belongs to the page component, so encapsulated styles would miss it.
  // Every selector in the stylesheet is scoped under .legal-layout instead.
  encapsulation: ViewEncapsulation.None,
})
export class LegalLayout {
  private readonly authService = inject(AuthService);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  readonly heading = input.required<string>();
  readonly lastUpdated = input.required<string>();

  readonly homeRoute = this.authService.isLoggedIn() ? '/dashboard' : '/login';

  scrollToTop(): void {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    // Focus follows the view, so keyboard and screen reader users start again from the title.
    this.title().nativeElement.focus({ preventScroll: true });
  }
}
