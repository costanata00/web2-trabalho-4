import type { Clock } from '../../application/ports/Clock.js';
import type { LoginAttemptRepository, LoginAttemptStatus } from '../../application/ports/LoginAttemptRepository.js';
import type { InMemoryDatabase } from './InMemoryDatabase.js';

export class InMemoryLoginAttemptRepository implements LoginAttemptRepository {
  constructor(
    private readonly db: InMemoryDatabase,
    private readonly clock: Clock,
  ) {}

  async save(attempt: { email: string | null; status: LoginAttemptStatus }): Promise<void> {
    this.db.loginAttempts.push({
      email: attempt.email,
      status: attempt.status,
      occurredAt: new Date(this.clock.now()),
    });
  }
}
