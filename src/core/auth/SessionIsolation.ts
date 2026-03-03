import type { SessionManager } from '../session/SessionManager.js';
import type { Session, CreateSessionOptions } from '../session/types.js';

export class SessionIsolation {
  private readonly sessionManager: SessionManager;
  private readonly userSessions = new Map<string, string>();

  constructor(sessionManager: SessionManager) {
    this.sessionManager = sessionManager;
  }

  getSessionForUser(userId: string, opts?: CreateSessionOptions): Session {
    const existing = this.userSessions.get(userId);
    if (existing) {
      const session = this.sessionManager.getSession(existing);
      if (session && session.status === 'active') return session;
    }
    const session = this.sessionManager.createSession(opts);
    this.userSessions.set(userId, session.id);
    return session;
  }

  getUserSession(userId: string): Session | undefined {
    const id = this.userSessions.get(userId);
    if (!id) return undefined;
    return this.sessionManager.getSession(id);
  }

  releaseSession(userId: string): void {
    const id = this.userSessions.get(userId);
    if (id) {
      this.sessionManager.archiveSession(id);
      this.userSessions.delete(userId);
    }
  }

  getActiveUserIds(): string[] {
    return Array.from(this.userSessions.keys());
  }
}
