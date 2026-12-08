import { InvalidLoginCodeError, TooManyAttemptsError } from '../../domain/errors.js';
import type { LoginAttemptRepository } from '../ports/LoginAttemptRepository.js';
import type { SessionStore } from '../ports/SessionStore.js';
import type { TokenGenerator } from '../ports/TokenGenerator.js';
import type { ChallengeStore } from '../ports/ChallengeStore.js';

export interface VerifyLoginCodeInput {
  challengeId: string;
  code: string;
}

export class VerifyLoginCode {
  constructor(
    private readonly challenges: ChallengeStore,
    private readonly sessions: SessionStore,
    private readonly tokens: TokenGenerator,
    private readonly attempts: LoginAttemptRepository,
    private readonly maxFailedAttempts: number,
    private readonly sessionTtlSeconds: number,
  ) {}

  async execute(input: VerifyLoginCodeInput): Promise<{ token: string; expiresIn: number }> {
    const challenge = await this.challenges.find(input.challengeId);
    if (!challenge) {
      await this.attempts.save({ email: null, status: 'INVALID_CHALLENGE' });
      throw new InvalidLoginCodeError();
    }
    const { email } = challenge;

    if (challenge.code !== input.code) {
      const failed = await this.challenges.registerFailedAttempt(input.challengeId);
      if (failed > this.maxFailedAttempts) {
        await this.challenges.delete(input.challengeId);
        await this.attempts.save({ email, status: 'BLOCKED' });
        throw new TooManyAttemptsError();
      }
      await this.attempts.save({ email, status: 'INVALID_CODE' });
      throw new InvalidLoginCodeError();
    }

    const consumed = await this.challenges.consume(input.challengeId);
    if (!consumed) {
      await this.attempts.save({ email, status: 'INVALID_CHALLENGE' });
      throw new InvalidLoginCodeError();
    }

    const token = this.tokens.generate();
    await this.sessions.create(token, { email }, this.sessionTtlSeconds);
    await this.attempts.save({ email, status: 'SUCCESS' });
    return { token, expiresIn: this.sessionTtlSeconds };
  }
}
