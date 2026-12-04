import { Component, ViewEncapsulation, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { Logo } from '@shared/ui/logo/logo';

@Component({
  selector: 'app-legal-layout',
  imports: [RouterLink, Logo],
  templateUrl: './legal-layout.html',
  styleUrl: './legal-layout.scss',
  // Projected content belongs to the page component, so encapsulated styles would miss it.
  // Every selector in the stylesheet is scoped under .legal-layout instead.
  encapsulation: ViewEncapsulation.None,
})
export class LegalLayout {
  private readonly authService = inject(AuthService);

  readonly heading = input.required<string>();
  readonly lastUpdated = input.required<string>();

  readonly homeRoute = this.authService.isLoggedIn() ? '/dashboard' : '/login';
}
