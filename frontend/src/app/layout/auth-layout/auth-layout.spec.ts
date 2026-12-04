import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AuthLayout } from './auth-layout';

describe('AuthLayout', () => {
  let fixture: ComponentFixture<AuthLayout>;

  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AuthLayout],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(AuthLayout);
    fixture.detectChanges();
  });

  it('puts the brand and the page in one column so they share a left edge', () => {
    const column = el().querySelector('.content__column');

    expect(column?.querySelector('.content__brand')).toBeTruthy();
    expect(column?.querySelector('router-outlet')).toBeTruthy();
  });

  it('shows a larger logo above the form for when the hero is hidden', () => {
    expect(el().querySelector('.content__brand .logo--lg')).toBeTruthy();
    expect(el().querySelector('.content__brand')?.getAttribute('aria-label')).toBe('Cadence');
  });

  it('links to the privacy policy and terms of service', () => {
    const links = Array.from(el().querySelectorAll<HTMLAnchorElement>('.content__legal a'));

    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/privacy', '/terms']);
  });

  it('links to the story behind Cadence in the footer', () => {
    expect(el().querySelector('.content__footer .content__about')?.getAttribute('href')).toBe(
      '/about',
    );
  });

  it('opens every footer link in a new tab, so a half-filled form is kept', () => {
    const links = Array.from(el().querySelectorAll<HTMLAnchorElement>('.content__footer a'));

    expect(links).toHaveLength(3);
    expect(links.every((link) => link.target === '_blank' && link.rel === 'noopener')).toBe(true);
  });
});
