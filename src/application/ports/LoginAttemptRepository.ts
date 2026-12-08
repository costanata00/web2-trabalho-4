export const LOGIN_ATTEMPT_STATUSES = [
  'INVALID_CREDENTIALS',
  'CODE_SENT',
  'INVALID_CODE',
  'BLOCKED',
  'INVALID_CHALLENGE',
  'SUCCESS',
] as const;

export type LoginAttemptStatus = (typeof LOGIN_ATTEMPT_STATUSES)[number];

export interface LoginAttemptRepository {
  save(attempt: { email: string | null; status: LoginAttemptStatus }): Promise<void>;
}
