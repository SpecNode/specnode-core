export type SessionStatus = 'active' | 'archived' | 'reset';
export type TurnRole = 'user' | 'assistant' | 'system' | 'tool';

export interface Session {
  id: string;
  title?: string;
  model?: string;
  provider?: string;
  status: SessionStatus;
  tokenCount: number;
  turnCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SessionTurn {
  id: string;
  sessionId: string;
  role: TurnRole;
  content: string;
  tokenCount: number;
  model?: string;
  provider?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface SessionSearchResult {
  turnId: string;
  sessionId: string;
  snippet: string;
  rank: number;
}

export interface CreateSessionOptions {
  title?: string;
  model?: string;
  provider?: string;
}

export interface AddTurnOptions {
  role: TurnRole;
  content: string;
  tokenCount?: number;
  model?: string;
  provider?: string;
  metadata?: Record<string, unknown>;
}
