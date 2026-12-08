import type { Clock } from '../../application/ports/Clock.js';
import type { Challenge, ChallengeStore } from '../../application/ports/ChallengeStore.js';

export class InMemoryChallengeStore implements ChallengeStore {
  private readonly entries = new Map<string, { challenge: Challenge; attempts: number; expiresAt: number }>();

  constructor(private readonly clock: Clock) {}

  async save(id: string, challenge: Challenge, ttlSeconds: number): Promise<void> {
    this.entries.set(id, { challenge, attempts: 0, expiresAt: this.clock.now() + ttlSeconds * 1000 });
  }

  async find(id: string): Promise<Challenge | undefined> {
    return this.live(id)?.challenge;
  }

  async consume(id: string): Promise<Challenge | undefined> {
    const entry = this.live(id);
    this.entries.delete(id);
    return entry?.challenge;
  }

  async registerFailedAttempt(id: string): Promise<number> {
    const entry = this.live(id);
    if (!entry) return 1;
    return ++entry.attempts;
  }

  async delete(id: string): Promise<void> {
    this.entries.delete(id);
  }

  private live(id: string) {
    const entry = this.entries.get(id);
    return entry && this.clock.now() < entry.expiresAt ? entry : undefined;
  }
}
