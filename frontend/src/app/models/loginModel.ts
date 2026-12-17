export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

export type OnboardingStatus = 'pending' | 'completed' | 'dismissed';

export interface UserProfile {
  id: string;
  email: string;
  display_name?: string | null;
  avatar_url?: string | null;
  has_password: boolean;
  profileInitial: string;
  onboarding_status?: OnboardingStatus | null;
  last_seen_whats_new_release_id?: number | null;
}
