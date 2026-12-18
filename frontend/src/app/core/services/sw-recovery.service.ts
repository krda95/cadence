import { DOCUMENT, inject, Injectable, InjectionToken } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';

/** Full page reload; a token so tests can replace it. */
export const PAGE_RELOAD = new InjectionToken<() => void>('PAGE_RELOAD', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.reload();
  },
});

/**
 * Reloads the page when the service worker can no longer serve this version of the app
 * (e.g. the browser evicted part of its cache and the old files are gone from the server).
 */
@Injectable({ providedIn: 'root' })
export class SwRecoveryService {
  constructor() {
    const swUpdate = inject(SwUpdate);
    const reload = inject(PAGE_RELOAD);

    // Off in `ng serve`, during prerendering and in browsers without service workers.
    if (!swUpdate.isEnabled) {
      return;
    }

    swUpdate.unrecoverable.subscribe(() => reload());
  }
}
