import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { provideRouter } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { Landing } from './landing';

describe('Landing', () => {
  let fixture: ComponentFixture<Landing>;

  const el = () => fixture.nativeElement as HTMLElement;
  const hrefs = (selector: string) =>
    Array.from(el().querySelectorAll<HTMLAnchorElement>(selector)).map((link) =>
      link.getAttribute('href'),
    );

  async function render(options: { loggedIn?: boolean; platform?: string } = {}) {
    await TestBed.configureTestingModule({
      imports: [Landing],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: options.platform ?? 'browser' },
      ],
    }).compileComponents();

    vi.spyOn(TestBed.inject(AuthService), 'isLoggedIn').mockReturnValue(options.loggedIn ?? false);

    fixture = TestBed.createComponent(Landing);
    await fixture.whenStable();
  }

  it('names the app and explains what it is for', async () => {
    await render();

    expect(el().querySelector('.landing__eyebrow')?.textContent).toContain('Cadence');
    expect(el().querySelector('h1')?.textContent).toContain('habits');
    expect(el().querySelector('.landing__lead')?.textContent).toContain(
      'Cadence is a free habit and goal tracker',
    );
  });

  it('offers sign up and sign in to a visitor', async () => {
    await render();

    expect(hrefs('.landing__actions a')).toEqual(['/register', '/login']);
  });

  it('takes a signed-in user straight to the dashboard', async () => {
    await render({ loggedIn: true });

    expect(hrefs('.landing__actions a')).toEqual(['/dashboard']);
    expect(el().querySelector('.landing__nav-link')?.textContent).toContain('Open Cadence');
  });

  it('renders the signed-out page on the server, where there is no session to read', async () => {
    await render({ loggedIn: true, platform: 'server' });

    expect(hrefs('.landing__actions a')).toEqual(['/register', '/login']);
  });

  it('explains Google sign-in and links to the policy section about it', async () => {
    await render();

    expect(el().querySelector('.landing__google')?.textContent).toContain(
      'only your name, email address and profile picture',
    );
    expect(hrefs('.landing__google a')).toEqual(['/privacy#google-user-data']);
  });

  it('links to the legal documents in the footer', async () => {
    await render();

    expect(hrefs('.site-footer__links a')).toEqual(['/privacy', '/terms', '/about']);
  });
});
