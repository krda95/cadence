import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  withViewTransitions,
  withInMemoryScrolling,
} from '@angular/router';
import { AuthLayout } from '@layout/auth-layout/auth-layout';
import { routes } from './app.routes';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { authInterceptor } from './core/interceptors/auth.interceptor';
import { timezoneInterceptor } from './core/interceptors/timezone.interceptor';
import { coldStartInterceptor } from './core/interceptors/cold-start.interceptor';
import { SwRecoveryService } from './core/services/sw-recovery.service';
import { AuthService } from './core/services/auth.service';
import { PushNotificationsService } from './core/services/push-notifications.service';

const usesAuthLayout = (snapshot: ActivatedRouteSnapshot): boolean =>
  snapshot.pathFromRoot.some((route) => route.component === AuthLayout) ||
  snapshot.children.some(usesAuthLayout);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withInMemoryScrolling({
        anchorScrolling: 'enabled',

        scrollPositionRestoration: 'enabled',
      }),
      // Signing in or out is a change of world, not of page: cross-fade it. Moving between
      // pages inside the app stays instant, so nothing else is slowed down.
      withViewTransitions({
        onViewTransitionCreated: ({ transition, from, to }) => {
          if (usesAuthLayout(from) === usesAuthLayout(to)) {
            transition.skipTransition();
          }
        },
      }),
    ),
    provideHttpClient(
      withInterceptors([coldStartInterceptor, authInterceptor, timezoneInterceptor]),
    ),
    // Off in `ng serve`; registered once the app is idle (or after 30 s) so it never
    // competes with the first, possibly slow, API request.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppInitializer(() => {
      inject(SwRecoveryService);
      // Re-registers this device after sign-in; never blocks start-up.
      inject(PushNotificationsService).watchSession(inject(AuthService).currentUser);
    }),
  ],
};
