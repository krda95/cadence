export interface ResetPasswordRequest {
  access_token: string;
  password: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface DeleteAccountRequest {
  password?: string;
  confirmation?: string;
}
