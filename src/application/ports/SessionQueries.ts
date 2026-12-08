import type { Session } from './SessionStore.js';

export interface SessionQueries {
  findByToken(token: string): Promise<Session | undefined>;
}
