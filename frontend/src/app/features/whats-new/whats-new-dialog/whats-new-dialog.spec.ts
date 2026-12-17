import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ChangelogRelease } from '@models/whatsNewModel';
import { WhatsNewService } from '../whats-new.service';
import { WhatsNewDialog } from './whats-new-dialog';

const RELEASE: ChangelogRelease = {
  id: 7,
  date: '2026-12-17',
  title: 'Release title',
  description: 'Release description',
};

describe('WhatsNewDialog', () => {
  let fixture: ComponentFixture<WhatsNewDialog>;
  let acknowledge: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes(label))!;

  beforeEach(() => {
    const isDialogOpen = signal(true);
    // Like the real service: acknowledging closes the dialog.
    acknowledge = vi.fn(() => isDialogOpen.set(false));

    TestBed.configureTestingModule({
      imports: [WhatsNewDialog],
      providers: [
        provideRouter([]),
        { provide: WhatsNewService, useValue: { latest: RELEASE, isDialogOpen, acknowledge } },
      ],
    });

    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
    fixture = TestBed.createComponent(WhatsNewDialog);
    fixture.detectChanges();
  });

  it('shows the latest release', () => {
    const text = el().textContent ?? '';

    expect(text).toContain("What's New");
    expect(text).toContain('Release title');
    expect(text).toContain('December 17, 2026');
    expect(text).toContain('Release description');
  });

  it('Got it acknowledges the release', () => {
    button('Got it').click();

    expect(acknowledge).toHaveBeenCalledExactlyOnceWith(7);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('View all updates acknowledges and opens the changelog in Settings', () => {
    button('View all updates').click();

    expect(acknowledge).toHaveBeenCalledExactlyOnceWith(7);
    expect(navigate).toHaveBeenCalledWith(['/settings'], { fragment: 'settings-whats-new' });
  });

  it('closing the dialog (Esc, ×, backdrop) acknowledges the release', () => {
    el().querySelector('dialog')!.dispatchEvent(new Event('close'));

    expect(acknowledge).toHaveBeenCalledExactlyOnceWith(7);
  });

  it('does not acknowledge twice when a button already closed it', () => {
    button('Got it').click();
    el().querySelector('dialog')!.dispatchEvent(new Event('close'));

    expect(acknowledge).toHaveBeenCalledTimes(1);
  });
});
