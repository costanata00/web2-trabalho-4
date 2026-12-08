import type { Clock } from '../../application/ports/Clock.js';
import type { SessionQueries } from '../../application/ports/SessionQueries.js';
import type { Session, SessionStore } from '../../application/ports/SessionStore.js';

export class InMemorySessionStore implements SessionStore, SessionQueries {
  private readonly entries = new Map<string, { session: Session; expiresAt: number }>();

  constructor(private readonly clock: Clock) {}

  async create(token: string, session: Session, ttlSeconds: number): Promise<void> {
    this.entries.set(token, { session, expiresAt: this.clock.now() + ttlSeconds * 1000 });
  }

  async findByToken(token: string): Promise<Session | undefined> {
    const entry = this.entries.get(token);
    return entry && this.clock.now() < entry.expiresAt ? entry.session : undefined;
  }
}
