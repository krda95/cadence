import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Public pages are rendered to static HTML at build time, so visitors and crawlers that do
 * not run JavaScript (such as Google's OAuth verification) still see their content.
 * Everything else renders in the browser, as before.
 */
export const serverRoutes: ServerRoute[] = [
  { path: 'home', renderMode: RenderMode.Prerender },
  { path: 'privacy', renderMode: RenderMode.Prerender },
  { path: 'terms', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Client },
];
