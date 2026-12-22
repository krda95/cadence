import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { UserProfile } from '@models/loginModel';
import { OnboardingService } from '@features/onboarding/onboarding.service';
import { Settings } from './settings';
import { WhatsNewService } from '@features/whats-new/whats-new.service';
import { ChangelogRelease } from '@models/whatsNewModel';

const release = (id: number, date: string): ChangelogRelease => ({
  id,
  date,
  title: `Release ${id}`,
  description: `What changed in ${id}`,
});

describe('Settings', () => {
  let fixture: ComponentFixture<Settings>;
  let auth: AuthService;

  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    auth = TestBed.inject(AuthService);
    fixture = TestBed.createComponent(Settings);
  });

  it('shows the Notifications section', () => {
    fixture.detectChanges();

    const heading = el().querySelector('#settings-notifications');
    expect(heading?.textContent?.trim()).toBe('Notifications');
    expect(el().querySelector('app-notification-settings')).toBeTruthy();
  });

  it('shows a skeleton instead of placeholder text until the profile is known', () => {
    fixture.detectChanges();

    expect(el().querySelector('.settings__skeleton')).toBeTruthy();
    expect(el().textContent).not.toContain('No email');
  });

  it("shows the user's name exactly as written", () => {
    auth.currentUser.set({
      display_name: 'ada van der Berg',
      email: 'ada@example.com',
      profileInitial: 'A',
    } as UserProfile);
    fixture.detectChanges();

    const name = el().querySelector('.profile__name');
    expect(name?.textContent?.trim()).toBe('ada van der Berg');
    expect(getComputedStyle(name!).textTransform).not.toBe('capitalize');
    expect(el().querySelector('.profile__email')?.textContent).toContain('ada@example.com');
  });

  it('lists the score bands from the shared thresholds', () => {
    fixture.detectChanges();

    const values = Array.from(
      el().querySelectorAll('[aria-labelledby="settings-thresholds"] .threshold__value'),
    ).map((node) => node.textContent?.trim());

    expect(values).toEqual(['91–100%', '76–90%', '61–75%', '0–60%']);
  });
  it('opens the setup wizard from Getting started for any account', () => {
    fixture.detectChanges();
    const onboarding = TestBed.inject(OnboardingService);

    const button = Array.from(
      el().querySelectorAll<HTMLButtonElement>(
        '[aria-labelledby="settings-getting-started"] button',
      ),
    ).find((node) => node.textContent?.includes('Run setup wizard'));
    button!.click();

    expect(onboarding.isOpen()).toBe(true);
  });
});

describe("Settings: What's New", () => {
  let fixture: ComponentFixture<Settings>;
  const el = () => fixture.nativeElement as HTMLElement;
  const releases = [release(3, '2027-02-01'), release(2, '2027-01-10'), release(1, '2026-12-17')];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: WhatsNewService, useValue: { releases, latest: releases[0] } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Settings);
    fixture.detectChanges();
  });

  it('has a section the dialog can link to', () => {
    expect(el().querySelector('#settings-whats-new')?.textContent).toContain("What's New");
  });

  it('lists versions newest first', () => {
    const labels = fixture.componentInstance.releaseOptions.map((option) => option.label);

    expect(labels).toEqual([
      'Release 3',
      'Release 2',
      'Release 1',
    ]);
  });

  it('shows the latest release by default', () => {
    expect(el().querySelector('.release__description')?.textContent).toContain('What changed in 3');
  });

  it('shows the release picked in the dropdown', () => {
    el()
      .querySelector<HTMLButtonElement>('#settings-whats-new ~ app-select .select__trigger')!
      .click();
    fixture.detectChanges();

    Array.from(el().querySelectorAll<HTMLElement>('.select__option'))
      .find((option) => option.textContent?.includes('Release 1'))!
      .click();
    fixture.detectChanges();

    expect(el().querySelector('.release__title')?.textContent).toContain('Release 1');
    expect(el().querySelector('.release__description')?.textContent).toContain('What changed in 1');
  });
});
