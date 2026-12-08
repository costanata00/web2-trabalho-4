import type { RedisClientType } from 'redis';
import type { Challenge, ChallengeStore } from '../../application/ports/ChallengeStore.js';

export type RedisClient = RedisClientType<{}, {}, {}, 3, {}>;

export class RedisChallengeStore implements ChallengeStore {
  constructor(private readonly redis: RedisClient) {}

  async save(id: string, challenge: Challenge, ttlSeconds: number): Promise<void> {
    const expiration = { type: 'EX', value: ttlSeconds } as const;
    await this.redis
      .multi()
      .set(challengeKey(id), JSON.stringify(challenge), { expiration })
      .set(attemptsKey(id), '0', { expiration })
      .exec();
  }

  async find(id: string): Promise<Challenge | undefined> {
    return parse(await this.redis.get(challengeKey(id)));
  }

  async consume(id: string): Promise<Challenge | undefined> {
    const challenge = parse(await this.redis.getDel(challengeKey(id)));
    if (challenge) await this.redis.del(attemptsKey(id));
    return challenge;
  }

  async registerFailedAttempt(id: string): Promise<number> {
    return this.redis.incr(attemptsKey(id));
  }

  async delete(id: string): Promise<void> {
    await this.redis.del([challengeKey(id), attemptsKey(id)]);
  }
}

const challengeKey = (id: string) => `2fa:${id}`;
const attemptsKey = (id: string) => `2fa:${id}:attempts`;

function parse(raw: string | null): Challenge | undefined {
  return raw ? (JSON.parse(raw) as Challenge) : undefined;
}
