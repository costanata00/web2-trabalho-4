export interface Session {
  email: string;
}

export interface SessionStore {
  create(token: string, session: Session, ttlSeconds: number): Promise<void>;
}
