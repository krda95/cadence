import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { LucideArrowRight } from '@lucide/angular';

import { Logo } from '@shared/ui/logo/logo';

@Component({
  selector: 'app-auth-layout',
  imports: [RouterLink, RouterOutlet, Logo, LucideArrowRight],
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.scss',
})
export class AuthLayout {}
