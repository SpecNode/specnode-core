import { EventEmitter } from 'events';

export type ResetTrigger = 'daily' | 'idle' | 'token_limit' | 'manual';

export interface ResetPolicyConfig {
  enabled: boolean;
  trigger: ResetTrigger;
  dailyHour?: number;
  idleTimeoutMinutes?: number;
  tokenLimit?: number;
  flushBeforeReset?: boolean;
}

export interface ResetEvent {
  trigger: ResetTrigger;
  sessionId: string;
  timestamp: string;
  flushed: boolean;
}

export class ResetPolicy extends EventEmitter {
  private readonly config: ResetPolicyConfig;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private dailyTimer: ReturnType<typeof setTimeout> | null = null;
  private lastActivity: number = Date.now();
  private active = false;

  constructor(config: ResetPolicyConfig) {
    super();
    this.config = config;
  }

  start(sessionId: string): void {
    if (!this.config.enabled || this.active) return;
    this.active = true;
    this.lastActivity = Date.now();

    if (this.config.trigger === 'idle' && this.config.idleTimeoutMinutes) {
      this._startIdleMonitor(sessionId);
    }

    if (this.config.trigger === 'daily' && this.config.dailyHour !== undefined) {
      this._startDailyMonitor(sessionId);
    }
  }

  stop(): void {
    this.active = false;
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    if (this.dailyTimer) { clearTimeout(this.dailyTimer); this.dailyTimer = null; }
  }

  recordActivity(): void {
    this.lastActivity = Date.now();
  }

  checkTokenLimit(currentTokens: number, sessionId: string): boolean {
    if (!this.config.enabled || this.config.trigger !== 'token_limit') return false;
    if (!this.config.tokenLimit) return false;

    if (currentTokens >= this.config.tokenLimit) {
      this._triggerReset('token_limit', sessionId);
      return true;
    }
    return false;
  }

  triggerManual(sessionId: string): void {
    this._triggerReset('manual', sessionId);
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  getConfig(): ResetPolicyConfig {
    return { ...this.config };
  }

  private _triggerReset(trigger: ResetTrigger, sessionId: string): void {
    const event: ResetEvent = {
      trigger,
      sessionId,
      timestamp: new Date().toISOString(),
      flushed: this.config.flushBeforeReset ?? false,
    };
    this.emit('reset', event);
  }

  private _startIdleMonitor(sessionId: string): void {
    const checkMs = 60_000; // check every minute
    const timeoutMs = (this.config.idleTimeoutMinutes ?? 120) * 60_000;

    this.idleTimer = setInterval(() => {
      if (!this.active) return;
      if (Date.now() - this.lastActivity >= timeoutMs) {
        this._triggerReset('idle', sessionId);
        this.stop();
      }
    }, checkMs);
  }

  private _startDailyMonitor(sessionId: string): void {
    const checkMs = 60_000;
    const targetHour = this.config.dailyHour ?? 0;

    this.dailyTimer = setInterval(() => {
      if (!this.active) return;
      const now = new Date();
      if (now.getHours() === targetHour && now.getMinutes() === 0) {
        this._triggerReset('daily', sessionId);
      }
    }, checkMs);
  }
}
