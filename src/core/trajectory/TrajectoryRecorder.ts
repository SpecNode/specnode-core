import type { TrajectoryTurn } from './types.js';

export class TrajectoryRecorder {
  private readonly turns: TrajectoryTurn[] = [];
  private readonly sessionId: string;
  private recording: boolean;

  constructor(sessionId: string, enabled = true) {
    this.sessionId = sessionId;
    this.recording = enabled;
  }

  record(turn: TrajectoryTurn): void {
    if (!this.recording) return;
    this.turns.push(turn);
  }

  getTurns(): TrajectoryTurn[] { return [...this.turns]; }
  getSessionId(): string { return this.sessionId; }
  isRecording(): boolean { return this.recording; }
  pause(): void { this.recording = false; }
  resume(): void { this.recording = true; }
  clear(): void { this.turns.length = 0; }
  get size(): number { return this.turns.length; }
}
