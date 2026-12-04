import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SiteFooter } from './site-footer';

@Component({
  imports: [SiteFooter],
  template: `
    <main><h1>Privacy Policy</h1></main>
    <app-site-footer />
  `,
})
class DefaultNoteHost {}

@Component({
  imports: [SiteFooter],
  template: `<app-site-footer>© 2026 Someone else</app-site-footer>`,
})
class CustomNoteHost {}

describe('SiteFooter', () => {
  let fixture: ComponentFixture<DefaultNoteHost>;

  const el = () => fixture.nativeElement as HTMLElement;
  const clickBackToTop = () => el().querySelector<HTMLButtonElement>('.site-footer__top')?.click();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DefaultNoteHost, CustomNoteHost],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(DefaultNoteHost);
    await fixture.whenStable();
  });

  it('links to the legal documents and the story behind Cadence', () => {
    const links = Array.from(el().querySelectorAll<HTMLAnchorElement>('.site-footer__links a'));

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/privacy',
      '/terms',
      '/about',
    ]);
  });

  it('shows the Cadence copyright unless the page gives its own note', async () => {
    expect(el().querySelector('.site-footer__note')?.textContent?.trim()).toBe('© 2026 Cadence');

    const custom = TestBed.createComponent(CustomNoteHost);
    await custom.whenStable();

    expect(
      (custom.nativeElement as HTMLElement)
        .querySelector('.site-footer__note')
        ?.textContent?.trim(),
    ).toBe('© 2026 Someone else');
  });

  it('scrolls back to the top and moves focus to the page title', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);

    clickBackToTop();

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(document.activeElement).toBe(el().querySelector('main h1'));
  });

  it('jumps without animation when the user prefers reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);

    clickBackToTop();

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });
});
