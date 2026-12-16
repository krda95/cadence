import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  GoalCreate,
  GoalEntryDayResponse,
  GoalEntryResponse,
  GoalFromTemplateCreate,
  GoalResponse,
  GoalTemplate,
  GoalUpdate,
} from '../../models/goalModel';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';
import { DailyProgressResponse, DayProgressResponse } from '@models/progressModel';

@Injectable({
  providedIn: 'root',
})
export class GoalsService {
  private readonly http = inject(HttpClient);
  private readonly apiGoalsUrl = `${environment.apiUrl}/goals`;
  private readonly apiTemplatesUrl = `${environment.apiUrl}/goal-templates`;

  createGoal(goal: GoalCreate) {
    return this.http.post<GoalCreate>(this.apiGoalsUrl, goal);
  }

  getGoal(id: string): Observable<GoalResponse> {
    return this.http.get<GoalResponse>(`${this.apiGoalsUrl}/${id}`);
  }

  updateGoal(id: string, goal: GoalUpdate): Observable<GoalResponse> {
    return this.http.patch<GoalResponse>(`${this.apiGoalsUrl}/${id}`, goal);
  }

  reorderGoals(goalIds: string[]): Observable<void> {
    return this.http.put<void>(`${this.apiGoalsUrl}/order`, {
      goal_ids: goalIds,
    });
  }

  getGoals(): Observable<GoalResponse[]> {
    return this.http.get<GoalResponse[]>(this.apiGoalsUrl);
  }

  getTemplates(): Observable<GoalTemplate[]> {
    return this.http.get<GoalTemplate[]>(this.apiTemplatesUrl);
  }

  createFromTemplate(body: GoalFromTemplateCreate): Observable<GoalResponse> {
    return this.http.post<GoalResponse>(`${this.apiGoalsUrl}/from-template`, body);
  }

  deleteGoal(id: string): Observable<GoalResponse> {
    return this.http.delete<GoalResponse>(`${this.apiGoalsUrl}/${id}`);
  }

  getEntriesForDate(date: string): Observable<GoalEntryDayResponse[]> {
    return this.http.get<GoalEntryDayResponse[]>(`${this.apiGoalsUrl}/entries`, {
      params: { date },
    });
  }

  upsertEntry(
    goalId: string,
    date: string,
    payload: {
      value: number;
      note: string | null;
    },
  ): Observable<GoalEntryResponse> {
    return this.http.put<GoalEntryResponse>(
      `${this.apiGoalsUrl}/${goalId}/entries/${date}`,
      payload,
    );
  }

  deleteEntry(goalId: string, date: string): Observable<void> {
    return this.http.delete<void>(`${this.apiGoalsUrl}/${goalId}/entries/${date}`);
  }

  getDayScore(date: string): Observable<DailyProgressResponse> {
    return this.http.get<DailyProgressResponse>(`${this.apiGoalsUrl}/progress/daily`, {
      params: { date },
    });
  }

  getProgressRange(dateFrom: string, dateTo: string): Observable<DayProgressResponse[]> {
    return this.http.get<DayProgressResponse[]>(`${this.apiGoalsUrl}/progress/range`, {
      params: { date_from: dateFrom, date_to: dateTo },
    });
  }
}
