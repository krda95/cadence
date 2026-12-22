import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { NotificationsApiService } from '@core/api/notifications-api.service';
import { PushNotificationsService, TestOutcome } from '@core/services/push-notifications.service';
import { DeviceStatus } from '@core/services/push-platform';
import { NotificationPreferences, PreferencesUpdate } from '@models/notificationModel';
import { Button } from '@shared/ui/button/button';
import { Switch } from '@shared/ui/switch/switch';

/** Statuses in which this device cannot start receiving push, so the reminder cannot be turned on here. */
const CANNOT_ENABLE: ReadonlySet<DeviceStatus> = new Set([
  'checking',
  'unsupported',
  'ios-install',
  'denied',
]);

const SAVE_FAILED = "Couldn't save. Please try again.";

const TEST_MESSAGES: Record<Exclude<TestOutcome['kind'], 'sent'>, string> = {
  resynced: 'This device was registered again. Try once more.',
  'not-configured': "Push isn't configured on the server.",
  failed: "Couldn't send a test. Please try again.",
};

@Component({
  selector: 'app-notification-settings',
  imports: [Switch, Button],
  templateUrl: './notification-settings.html',
  styleUrl: './notification-settings.scss',
})
export class NotificationSettings {
  private readonly api = inject(NotificationsApiService);
  private readonly push = inject(PushNotificationsService);

  readonly status = this.push.status;

  readonly preferences = signal<NotificationPreferences | null>(null);
  readonly loadError = signal(false);
  /** Saving the switch or the time, or waiting for the permission prompt. */
  readonly busy = signal(false);
  readonly testing = signal(false);
  readonly message = signal('');

  /** Where the user just moved the switch, shown at once while permission and saving run. */
  private readonly pendingReminder = signal<boolean | null>(null);

  readonly reminderOn = computed(() => this.preferences()?.daily_reminder_enabled ?? false);
  /** What the switch shows: the requested value while saving, then the server's again. */
  readonly switchChecked = computed(() => this.pendingReminder() ?? this.reminderOn());
  /** Turning off is always allowed: the reminder may have been turned on on another device. */
  readonly switchDisabled = computed(() => !this.reminderOn() && CANNOT_ENABLE.has(this.status()));

  constructor() {
    this.load();
    void this.push.refresh();
  }

  load(): void {
    this.loadError.set(false);
    this.api.getPreferences().subscribe({
      next: (preferences) => this.preferences.set(preferences),
      error: () => this.loadError.set(true),
    });
  }

  async onToggle(turnOn: boolean): Promise<void> {
    this.message.set('');
    this.busy.set(true);
    // Move the knob now; if anything below fails it slides back to the server's value.
    this.pendingReminder.set(turnOn);

    try {
      // Subscribe first: if permission is refused, nothing is saved and the switch stays off.
      if (turnOn && this.status() !== 'enabled') {
        const result = await this.push.enable();

        if (result !== 'enabled') {
          // 'denied' is explained by the device row, 'dismissed' needs no explanation.
          if (result === 'failed') this.message.set(SAVE_FAILED);
          return;
        }
      }

      await this.save({ daily_reminder_enabled: turnOn });
    } catch {
      this.message.set(SAVE_FAILED);
    } finally {
      this.pendingReminder.set(null);
      this.busy.set(false);
    }
  }

  async onEnableDevice(): Promise<void> {
    this.message.set('');
    this.busy.set(true);

    const result = await this.push.enable();
    if (result === 'failed') this.message.set(SAVE_FAILED);

    this.busy.set(false);
  }

  async onTimeChange(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const previous = this.preferences()?.reminder_time ?? '';
    this.message.set('');

    // Cleared field: nothing valid to save.
    if (!field.value) {
      field.value = previous;
      return;
    }

    try {
      await this.save({ reminder_time: field.value });
    } catch {
      field.value = previous;
      this.message.set("Couldn't save the time. Please try again.");
    }
  }

  async onSendTest(): Promise<void> {
    this.message.set('');
    this.testing.set(true);

    const outcome = await this.push.sendTest();
    this.message.set(
      outcome.kind === 'sent' ? `Test sent to ${outcome.sent} device(s).` : TEST_MESSAGES[outcome.kind],
    );

    this.testing.set(false);
  }

  private async save(update: PreferencesUpdate): Promise<void> {
    this.preferences.set(await firstValueFrom(this.api.updatePreferences(update)));
  }
}
