import { InvalidCredentialsError } from '../../domain/errors.js';
import type { CodeGenerator } from '../ports/CodeGenerator.js';
import type { EmailSender } from '../ports/EmailSender.js';
import type { LoginAttemptRepository } from '../ports/LoginAttemptRepository.js';
import type { PasswordHasher } from '../ports/PasswordHasher.js';
import type { TokenGenerator } from '../ports/TokenGenerator.js';
import type { ChallengeStore } from '../ports/ChallengeStore.js';
import type { UserRepository } from '../ports/UserRepository.js';

export interface StartLoginInput {
  email: string;
  password: string;
}

export class StartLogin {
  constructor(
    private readonly users: UserRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly codeGenerator: CodeGenerator,
    private readonly challengeIds: TokenGenerator,
    private readonly challenges: ChallengeStore,
    private readonly emailSender: EmailSender,
    private readonly attempts: LoginAttemptRepository,
    private readonly challengeTtlSeconds: number,
  ) {}

  async execute(input: StartLoginInput): Promise<{ challengeId: string; expiresIn: number }> {
    const email = input.email.toLowerCase();
    const user = await this.users.findByEmail(email);
    const senhaOk = user ? await this.passwordHasher.verify(input.password, user.passwordHash) : false;

    if (!user || !senhaOk || !user.verified) {
      await this.attempts.save({ email, status: 'INVALID_CREDENTIALS' });
      throw new InvalidCredentialsError();
    }

    const code = this.codeGenerator.generate();
    const challengeId = this.challengeIds.generate();
    await this.challenges.save(challengeId, { email: user.email, code }, this.challengeTtlSeconds);
    await this.emailSender.sendLoginCode(user, code);
    await this.attempts.save({ email: user.email, status: 'CODE_SENT' });

    return { challengeId, expiresIn: this.challengeTtlSeconds };
  }
}
