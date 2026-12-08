export interface Challenge {
  email: string;
  code: string;
}

export interface ChallengeStore {
  save(id: string, challenge: Challenge, ttlSeconds: number): Promise<void>;
  find(id: string): Promise<Challenge | undefined>;
  consume(id: string): Promise<Challenge | undefined>;
  registerFailedAttempt(id: string): Promise<number>;
  delete(id: string): Promise<void>;
}
