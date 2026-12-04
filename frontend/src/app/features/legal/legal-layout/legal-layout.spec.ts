import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { LegalLayout } from './legal-layout';

describe('LegalLayout', () => {
  let component: LegalLayout;
  let fixture: ComponentFixture<LegalLayout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LegalLayout],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(LegalLayout);
    fixture.componentRef.setInput('heading', 'Privacy Policy');
    fixture.componentRef.setInput('lastUpdated', 'December 4, 2026');
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('links to both legal documents at the end of the page', () => {
    const links = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>(
        '.legal-layout__related a',
      ),
    );

    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/privacy', '/terms']);
  });

  it('scrolls back to the top and moves focus to the title', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const element = fixture.nativeElement as HTMLElement;

    element.querySelector<HTMLButtonElement>('.legal-layout__top')?.click();

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(document.activeElement).toBe(element.querySelector('h1'));
  });

  it('jumps without animation when the user prefers reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.legal-layout__top')
      ?.click();

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });
});
