import type {
  ListLoginAttemptsFilter,
  LoginAttemptQueries,
  LoginAttemptSummary,
} from '../../application/ports/LoginAttemptQueries.js';
import type { Page } from '../../application/ports/UserQueries.js';
import type { InMemoryDatabase } from './InMemoryDatabase.js';

export class InMemoryLoginAttemptQueries implements LoginAttemptQueries {
  constructor(private readonly db: InMemoryDatabase) {}

  async list(filter: ListLoginAttemptsFilter): Promise<Page<LoginAttemptSummary>> {
    const email = filter.email?.toLowerCase();
    const matching = this.db.loginAttempts
      .filter((a) => (email === undefined || a.email === email) && (filter.status === undefined || a.status === filter.status))
      .reverse();

    const start = (filter.page - 1) * filter.pageSize;
    const items = matching
      .slice(start, start + filter.pageSize)
      .map((a) => ({ email: a.email, status: a.status, occurredAt: a.occurredAt }));

    return { items, total: matching.length, page: filter.page, pageSize: filter.pageSize };
  }
}
