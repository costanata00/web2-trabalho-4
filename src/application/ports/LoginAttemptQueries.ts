import type { LoginAttemptStatus } from './LoginAttemptRepository.js';
import type { Page } from './UserQueries.js';

export interface LoginAttemptSummary {
  email: string | null;
  status: LoginAttemptStatus;
  occurredAt: Date;
}

export interface ListLoginAttemptsFilter {
  email?: string;
  status?: LoginAttemptStatus;
  page: number;
  pageSize: number;
}

export interface LoginAttemptQueries {
  list(filter: ListLoginAttemptsFilter): Promise<Page<LoginAttemptSummary>>;
}
