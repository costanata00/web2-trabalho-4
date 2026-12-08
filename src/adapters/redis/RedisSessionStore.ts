import type { SessionQueries } from '../../application/ports/SessionQueries.js';
import type { Session, SessionStore } from '../../application/ports/SessionStore.js';
import type { RedisClient } from './RedisChallengeStore.js';

export class RedisSessionStore implements SessionStore, SessionQueries {
  constructor(private readonly redis: RedisClient) {}

  async create(token: string, session: Session, ttlSeconds: number): Promise<void> {
    await this.redis.set(key(token), JSON.stringify(session), {
      expiration: { type: 'EX', value: ttlSeconds },
    });
  }

  async findByToken(token: string): Promise<Session | undefined> {
    const raw = await this.redis.get(key(token));
    return raw ? (JSON.parse(raw) as Session) : undefined;
  }
}

const key = (token: string) => `session:${token}`;
