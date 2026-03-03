import { EventEmitter } from 'events';

export interface TokenMonitorOptions {
  maxTokens: number;
  warningThreshold?: number;
  criticalThreshold?: number;
}

export class TokenMonitor extends EventEmitter {
  private readonly maxTokens: number;
  private readonly warningThreshold: number;
  private readonly criticalThreshold: number;
  private cumulativeTokens = 0;
  private warningEmitted = false;
  private criticalEmitted = false;

  constructor(opts: TokenMonitorOptions) {
    super();
    this.maxTokens = opts.maxTokens;
    this.warningThreshold = opts.warningThreshold ?? 0.70;
    this.criticalThreshold = opts.criticalThreshold ?? 0.85;
  }

  addTokens(count: number): void {
    this.cumulativeTokens += count;
    const ratio = this.cumulativeTokens / this.maxTokens;

    if (!this.warningEmitted && ratio >= this.warningThreshold) {
      this.warningEmitted = true;
      this.emit('threshold:warning', { tokens: this.cumulativeTokens, ratio, maxTokens: this.maxTokens });
    }

    if (!this.criticalEmitted && ratio >= this.criticalThreshold) {
      this.criticalEmitted = true;
      this.emit('threshold:critical', { tokens: this.cumulativeTokens, ratio, maxTokens: this.maxTokens });
    }
  }

  getTokens(): number {
    return this.cumulativeTokens;
  }

  getRatio(): number {
    return this.cumulativeTokens / this.maxTokens;
  }

  isWarning(): boolean {
    return this.getRatio() >= this.warningThreshold;
  }

  isCritical(): boolean {
    return this.getRatio() >= this.criticalThreshold;
  }

  reset(): void {
    this.cumulativeTokens = 0;
    this.warningEmitted = false;
    this.criticalEmitted = false;
  }
}
