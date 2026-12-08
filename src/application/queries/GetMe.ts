import type { SessionQueries } from '../ports/SessionQueries.js';
import type { UserQueries } from '../ports/UserQueries.js';

export interface Me {
  name: string;
  email: string;
}

export class GetMe {
  constructor(
    private readonly sessions: SessionQueries,
    private readonly users: UserQueries,
  ) {}

  async execute(token: string): Promise<Me | undefined> {
    const session = await this.sessions.findByToken(token);
    if (!session) {
      return undefined;
    }
    const user = await this.users.findByEmail(session.email);
    return user ? { name: user.name, email: user.email } : undefined;
  }
}
