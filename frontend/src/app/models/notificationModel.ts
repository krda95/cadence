export interface NotificationPreferences {
  daily_reminder_enabled: boolean;
  /** "HH:MM", the format `<input type="time">` uses. */
  reminder_time: string;
  timezone: string | null;
}

/** Partial update: a missing field keeps its current value. */
export type PreferencesUpdate = Partial<
  Pick<NotificationPreferences, 'daily_reminder_enabled' | 'reminder_time'>
>;

export interface SubscriptionCreated {
  id: string;
}

export interface PushTestResult {
  sent: number;
  removed: number;
  failed: number;
}
