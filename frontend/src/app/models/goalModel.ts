export type GoalPeriod = 'daily' | 'weekly' | 'monthly';
export type GoalTargetType = 'min' | 'max';
export type GoalQuickActionType = 'none' | 'increment' | 'check';

export interface GoalCreate {
  name: string;
  icon: string | null;
  color: string | null;
  unit: string;
  period: GoalPeriod;
  target_type: GoalTargetType;
  target_value: number;
  quick_action_type: GoalQuickActionType;
  quick_action_step: number | null;
  is_active: boolean;
}

export type GoalTemplateKey =
  'steps' | 'water' | 'workouts' | 'reading' | 'meditation' | 'screen_time';

export interface GoalTemplate {
  key: GoalTemplateKey;
  name: string;
  icon: string;
  color: string;
  unit: string;
  period: GoalPeriod;
  target_type: GoalTargetType;
  target_value: number;
  quick_action_type: GoalQuickActionType;
  quick_action_step: number | null;
}

export interface GoalFromTemplateCreate {
  template_key: GoalTemplateKey;
  target_type: GoalTargetType;
  target_value: number;
}

export interface GoalUpdate {
  name?: string;
  icon?: string | null;
  color?: string | null;
  unit?: string;
  period?: GoalPeriod;
  target_type?: GoalTargetType;
  target_value?: number;
  quick_action_type?: GoalQuickActionType;
  quick_action_step?: number | null;
  is_active?: boolean;
}

export interface GoalResponse {
  id: string;
  owner_id: string;
  name: string;
  icon: string | null;
  color: string | null;
  unit: string;
  period: GoalPeriod;
  position: number;
  target_type: GoalTargetType;
  target_value: number;
  quick_action_type: GoalQuickActionType;
  quick_action_step: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface GoalEntryDayResponse {
  goal_id: string;
  name: string;
  icon: string | null;
  color: string | null;
  unit: string;
  period: GoalPeriod;
  target_type: GoalTargetType;
  target_value: number;
  quick_action_type: GoalQuickActionType;
  quick_action_step: number | null;
  entry_value: number | null;
  period_value: number;
  note: string | null;
}

export interface GoalEntryResponse {
  id: string;
  goal_id: string;
  entry_date: string;
  value: number;
  note: string | null;
  created_at: string;
  updated_at: string;
}
