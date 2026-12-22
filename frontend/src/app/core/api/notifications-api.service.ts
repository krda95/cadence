import { HttpBackend, HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import {
  NotificationPreferences,
  PreferencesUpdate,
  PushTestResult,
  SubscriptionCreated,
} from '@models/notificationModel';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class NotificationsApiService {
  private readonly http = inject(HttpClient);
  /**
   * Skips every interceptor. Used only at sign-out: with an expired token the auth interceptor
   * would try a refresh and, if that failed, log out again in the middle of signing out.
   */
  private readonly rawHttp = new HttpClient(inject(HttpBackend));
  private readonly apiUrl = `${environment.apiUrl}/notifications`;

  getPreferences(): Observable<NotificationPreferences> {
    return this.http.get<NotificationPreferences>(`${this.apiUrl}/preferences`);
  }

  updatePreferences(update: PreferencesUpdate): Observable<NotificationPreferences> {
    return this.http.patch<NotificationPreferences>(`${this.apiUrl}/preferences`, update);
  }

  registerSubscription(subscription: PushSubscriptionJSON): Observable<SubscriptionCreated> {
    return this.http.post<SubscriptionCreated>(`${this.apiUrl}/subscriptions`, subscription);
  }

  deleteSubscription(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/subscriptions/${id}`);
  }

  deleteSubscriptionWithToken(id: string, accessToken: string): Observable<void> {
    return this.rawHttp.delete<void>(`${this.apiUrl}/subscriptions/${id}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }

  sendTest(): Observable<PushTestResult> {
    return this.http.post<PushTestResult>(`${this.apiUrl}/test`, {});
  }
}
