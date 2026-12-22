import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';

import { NotificationsApiService } from '@core/api/notifications-api.service';
import { PushNotificationsService } from '@core/services/push-notifications.service';
import { DeviceStatus } from '@core/services/push-platform';
import { NotificationPreferences } from '@models/notificationModel';
import { NotificationSettings } from './notification-settings';

const prefs = (overrides: Partial<NotificationPreferences> = {}): NotificationPreferences => ({
  daily_reminder_enabled: false,
  reminder_time: '20:00',
  timezone: 'Europe/Warsaw',
  ...overrides,
});

describe('NotificationSettings', () => {
  let fixture: ComponentFixture<NotificationSettings>;
  let status: ReturnType<typeof signal<DeviceStatus>>;
  let push: {
    status: ReturnType<typeof signal<DeviceStatus>>;
    refresh: ReturnType<typeof vi.fn>;
    enable: ReturnType<typeof vi.fn>;
    sendTest: ReturnType<typeof vi.fn>;
  };
  let api: {
    getPreferences: ReturnType<typeof vi.fn>;
    updatePreferences: ReturnType<typeof vi.fn>;
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const switchButton = () => el().querySelector('button[role="switch"]') as HTMLButtonElement;
  const timeInput = () => el().querySelector('input[type="time"]') as HTMLInputElement | null;
  const buttonWithText = (text: string) =>
    [...el().querySelectorAll('button')].find((b) => b.textContent?.trim() === text) ?? null;

  beforeEach(() => {
    status = signal<DeviceStatus>('available');
    push = {
      status,
      refresh: vi.fn(() => Promise.resolve()),
      enable: vi.fn(),
      sendTest: vi.fn(),
    };
    api = {
      getPreferences: vi.fn(() => of(prefs())),
      // Echo the update back, like the API does.
      updatePreferences: vi.fn((update: Partial<NotificationPreferences>) =>
        of(prefs({ daily_reminder_enabled: true, ...update })),
      ),
    };
  });

  async function render(): Promise<void> {
    TestBed.configureTestingModule({
      imports: [NotificationSettings],
      providers: [
        { provide: PushNotificationsService, useValue: push },
        { provide: NotificationsApiService, useValue: api },
      ],
    });
    fixture = TestBed.createComponent(NotificationSettings);
    fixture.detectChanges();
    await settle();
  }

  async function settle(): Promise<void> {
    // The component awaits plain promises (permission, then saving) that Angular does not track,
    // so also let one macrotask pass for the whole chain to finish.
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  it('shows a skeleton until preferences load', async () => {
    const pending = new Subject<NotificationPreferences>();
    api.getPreferences.mockReturnValue(pending);
    await render();

    expect(el().querySelector('.notification-settings__skeleton')).toBeTruthy();
    expect(switchButton()).toBeNull();

    pending.next(prefs());
    await settle();

    expect(switchButton()).toBeTruthy();
  });

  it('refreshes the device status when opened', async () => {
    await render();

    expect(push.refresh).toHaveBeenCalled();
  });

  it('shows an error with retry when loading fails, and retry loads again', async () => {
    api.getPreferences.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render();

    expect(el().textContent).toContain("Couldn't load notification settings.");

    buttonWithText('Retry')!.click();
    await settle();

    expect(api.getPreferences).toHaveBeenCalledTimes(2);
    expect(switchButton()).toBeTruthy();
  });

  describe('switch', () => {
    it('turning on enables the device then saves the preference', async () => {
      const calls: string[] = [];
      push.enable.mockImplementation(async () => {
        calls.push('enable');
        return 'enabled';
      });
      api.updatePreferences.mockImplementation((update) => {
        calls.push('patch');
        return of(prefs({ ...update }));
      });
      await render();

      switchButton().click();
      await settle();

      expect(calls).toEqual(['enable', 'patch']);
      expect(api.updatePreferences).toHaveBeenCalledWith({ daily_reminder_enabled: true });
      expect(switchButton().getAttribute('aria-checked')).toBe('true');
    });

    it('moves the switch at once while turning on, before permission and saving finish', async () => {
      let finish!: (result: string) => void;
      push.enable.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await render();

      switchButton().click();
      fixture.detectChanges();

      expect(switchButton().getAttribute('aria-checked')).toBe('true');
      expect(switchButton().getAttribute('aria-busy')).toBe('true');

      finish('enabled');
      await settle();

      expect(switchButton().getAttribute('aria-checked')).toBe('true');
      expect(switchButton().hasAttribute('aria-busy')).toBe(false);
    });

    it('slides back when turning on fails', async () => {
      let finish!: (result: string) => void;
      push.enable.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await render();

      switchButton().click();
      fixture.detectChanges();
      expect(switchButton().getAttribute('aria-checked')).toBe('true');

      finish('dismissed');
      await settle();

      expect(switchButton().getAttribute('aria-checked')).toBe('false');
    });

    it('moves the switch at once while turning off', async () => {
      api.getPreferences.mockReturnValue(of(prefs({ daily_reminder_enabled: true })));
      const pending = new Subject<NotificationPreferences>();
      api.updatePreferences.mockReturnValue(pending);
      status.set('enabled');
      await render();

      switchButton().click();
      fixture.detectChanges();

      expect(switchButton().getAttribute('aria-checked')).toBe('false');

      pending.next(prefs({ daily_reminder_enabled: false }));
      pending.complete();
      await settle();

      expect(switchButton().getAttribute('aria-checked')).toBe('false');
    });

    it('turning on on an enabled device only saves the preference', async () => {
      status.set('enabled');
      await render();

      switchButton().click();
      await settle();

      expect(push.enable).not.toHaveBeenCalled();
      expect(api.updatePreferences).toHaveBeenCalledWith({ daily_reminder_enabled: true });
    });

    it('stays off when permission is denied', async () => {
      push.enable.mockImplementation(async () => {
        status.set('denied');
        return 'denied';
      });
      await render();

      switchButton().click();
      await settle();

      expect(api.updatePreferences).not.toHaveBeenCalled();
      expect(switchButton().getAttribute('aria-checked')).toBe('false');
      expect(el().textContent).toContain('Notifications are blocked.');
    });

    it('stays off without a message when the prompt is dismissed', async () => {
      push.enable.mockResolvedValue('dismissed');
      await render();

      switchButton().click();
      await settle();

      expect(api.updatePreferences).not.toHaveBeenCalled();
      expect(switchButton().getAttribute('aria-checked')).toBe('false');
      expect(el().querySelector('.notification-settings__message')?.textContent?.trim()).toBe('');
    });

    it('shows an error when enabling the device fails', async () => {
      push.enable.mockResolvedValue('failed');
      await render();

      switchButton().click();
      await settle();

      expect(api.updatePreferences).not.toHaveBeenCalled();
      expect(el().textContent).toContain("Couldn't save. Please try again.");
    });

    it('turning off saves only the preference', async () => {
      api.getPreferences.mockReturnValue(of(prefs({ daily_reminder_enabled: true })));
      status.set('enabled');
      await render();

      switchButton().click();
      await settle();

      expect(push.enable).not.toHaveBeenCalled();
      expect(api.updatePreferences).toHaveBeenCalledWith({ daily_reminder_enabled: false });
      expect(switchButton().getAttribute('aria-checked')).toBe('false');
    });

    it('keeps the switch as it was when saving fails', async () => {
      api.getPreferences.mockReturnValue(of(prefs({ daily_reminder_enabled: true })));
      api.updatePreferences.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      status.set('enabled');
      await render();

      switchButton().click();
      await settle();

      expect(switchButton().getAttribute('aria-checked')).toBe('true');
      expect(el().textContent).toContain("Couldn't save. Please try again.");
    });

    it('allows turning off on an unsupported device', async () => {
      api.getPreferences.mockReturnValue(of(prefs({ daily_reminder_enabled: true })));
      status.set('unsupported');
      await render();

      expect(switchButton().disabled).toBe(false);

      switchButton().click();
      await settle();

      expect(api.updatePreferences).toHaveBeenCalledWith({ daily_reminder_enabled: false });
    });

    for (const blocked of ['unsupported', 'ios-install', 'denied', 'checking'] as const) {
      it(`is disabled when off and the device is ${blocked}`, async () => {
        status.set(blocked);
        await render();

        expect(switchButton().disabled).toBe(true);
      });
    }
  });

  describe('this device', () => {
    it('shows Enable on this device when on and available, which only enables the device', async () => {
      api.getPreferences.mockReturnValue(of(prefs({ daily_reminder_enabled: true })));
      push.enable.mockResolvedValue('enabled');
      await render();

      buttonWithText('Enable on this device')!.click();
      await settle();

      expect(push.enable).toHaveBeenCalledTimes(1);
      expect(api.updatePreferences).not.toHaveBeenCalled();
    });

    it('shows nothing extra when off and available', async () => {
      await render();

      expect(buttonWithText('Enable on this device')).toBeNull();
      expect(buttonWithText('Send test')).toBeNull();
    });

    const texts: [DeviceStatus, string][] = [
      ['checking', 'Checking this device…'],
      ['unsupported', "Push notifications aren't supported in this browser."],
      [
        'ios-install',
        'On iPhone, add Cadence to your Home Screen first (Share → Add to Home Screen).',
      ],
      ['denied', 'Notifications are blocked. Allow them in your browser settings.'],
      ['enabled', 'Enabled on this device'],
    ];
    for (const [deviceStatus, text] of texts) {
      it(`shows "${text}" for ${deviceStatus}`, async () => {
        status.set(deviceStatus);
        await render();

        expect(el().textContent).toContain(text);
      });
    }
  });

  describe('reminder time', () => {
    it('is hidden while the reminder is off', async () => {
      await render();

      expect(timeInput()).toBeNull();
    });

    it('saves a changed time', async () => {
      api.getPreferences.mockReturnValue(of(prefs({ daily_reminder_enabled: true })));
      await render();

      expect(timeInput()!.value).toBe('20:00');

      timeInput()!.value = '07:30';
      timeInput()!.dispatchEvent(new Event('change'));
      await settle();

      expect(api.updatePreferences).toHaveBeenCalledWith({ reminder_time: '07:30' });
    });

    it('restores the previous time when saving fails', async () => {
      api.getPreferences.mockReturnValue(of(prefs({ daily_reminder_enabled: true })));
      api.updatePreferences.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      await render();

      timeInput()!.value = '07:30';
      timeInput()!.dispatchEvent(new Event('change'));
      await settle();

      expect(timeInput()!.value).toBe('20:00');
      expect(el().textContent).toContain("Couldn't save the time. Please try again.");
    });

    it('restores the time without saving when the field is cleared', async () => {
      api.getPreferences.mockReturnValue(of(prefs({ daily_reminder_enabled: true })));
      await render();

      timeInput()!.value = '';
      timeInput()!.dispatchEvent(new Event('change'));
      await settle();

      expect(api.updatePreferences).not.toHaveBeenCalled();
      expect(timeInput()!.value).toBe('20:00');
    });
  });

  describe('send test', () => {
    beforeEach(() => status.set('enabled'));

    it('shows the sent count', async () => {
      push.sendTest.mockResolvedValue({ kind: 'sent', sent: 2 });
      await render();

      buttonWithText('Send test')!.click();
      await settle();

      expect(el().textContent).toContain('Test sent to 2 device(s).');
    });

    it('shows the re-sync hint', async () => {
      push.sendTest.mockResolvedValue({ kind: 'resynced' });
      await render();

      buttonWithText('Send test')!.click();
      await settle();

      expect(el().textContent).toContain('This device was registered again. Try once more.');
    });

    it('shows when push is not configured on the server', async () => {
      push.sendTest.mockResolvedValue({ kind: 'not-configured' });
      await render();

      buttonWithText('Send test')!.click();
      await settle();

      expect(el().textContent).toContain("Push isn't configured on the server.");
    });
  });
});
