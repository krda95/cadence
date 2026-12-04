import { Routes } from '@angular/router';
import { AuthLayout } from '@layout/auth-layout/auth-layout';
import { Login } from '@features/auth/login/login';
import { ForgotPassword } from '@features/auth/forgot-password/forgot-password';
import { Register } from '@features/auth/register/register';
import { authGuard, guestGuard } from '@core/guards/auth.guard';
import { Dashboard } from '@features/dashboard/dashboard';
import { AppLayout } from '@layout/app-layout/app-layout';
import { ResetPassword } from '@features/auth/reset-password/reset-password';
import { Goals } from '@features/goals/goals';
import { GoalForm } from '@features/goals/goal-form/goal-form';
import { Settings } from '@features/settings/settings';
import { Today } from '@features/today/today';
import { History } from '@features/history/history';
import { AuthCallback } from '@features/auth/auth-callback/auth-callback';

export const routes: Routes = [
  {
    path: '',
    component: AuthLayout,
    children: [
      {
        path: '',
        redirectTo: 'login',
        pathMatch: 'full',
      },
      {
        path: 'login',
        component: Login,
        canActivate: [guestGuard],
      },
      {
        path: 'forgot-password',
        component: ForgotPassword,
        canActivate: [guestGuard],
      },
      {
        path: 'register',
        component: Register,
        canActivate: [guestGuard],
      },
      {
        path: 'reset-password',
        component: ResetPassword,
        canActivate: [guestGuard],
      },
      {
        path: 'auth/callback',
        component: AuthCallback,
      },
    ],
  },
  {
    path: 'about',
    loadComponent: () => import('@features/about/about').then((m) => m.About),
  },
  {
    path: 'privacy',
    title: 'Privacy Policy · Cadence',
    loadComponent: () => import('@features/legal/privacy/privacy').then((m) => m.Privacy),
  },
  {
    path: 'terms',
    title: 'Terms of Service · Cadence',
    loadComponent: () => import('@features/legal/terms/terms').then((m) => m.Terms),
  },
  {
    path: '',
    component: AppLayout,
    canActivate: [authGuard],
    children: [
      {
        path: 'dashboard',
        component: Dashboard,
      },
      {
        path: 'today',
        component: Today,
      },
      {
        path: 'history',
        component: History,
      },
      {
        path: 'goals',
        component: Goals,
        children: [
          {
            path: 'new',
            component: GoalForm,
          },
          {
            path: ':id/edit',
            component: GoalForm,
          },
        ],
      },
      {
        path: 'settings',
        component: Settings,
      },
    ],
  },
];
