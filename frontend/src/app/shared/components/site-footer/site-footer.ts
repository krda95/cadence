import { DOCUMENT } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/**
 * Footer of the public pages (home, legal documents, about). It fills the width its host is
 * given, so each page lines it up with its own content column.
 */
@Component({
  selector: 'app-site-footer',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './site-footer.html',
  styleUrl: './site-footer.scss',
})
export class SiteFooter {
  private readonly document = inject(DOCUMENT);

  /** The rule above the footer, for pages where nothing else sets it apart from the content. */
  readonly divider = input(true);

  scrollToTop(): void {
    const view = this.document.defaultView;
    const reduceMotion = view?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false;

    view?.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });

    // Focus follows the view, so keyboard and screen reader users start again from the title.
    const title = this.document.querySelector<HTMLElement>('main h1');

    if (title) {
      title.setAttribute('tabindex', '-1');
      title.focus({ preventScroll: true });
    }
  }
}
