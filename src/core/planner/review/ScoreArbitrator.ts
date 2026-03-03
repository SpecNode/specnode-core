import type { ConfigManager, PeerReviewConfig } from '../../connectivity/ConfigManager.js';
import type { Critique, RawCritiqueOutput, ReviewIteration } from './types.js';

export class ScoreArbitrator {
  private readonly config: PeerReviewConfig;

  constructor(configManager: ConfigManager) {
    this.config = configManager.getPeerReviewConfig();
  }

  calculate(raw: RawCritiqueOutput): Critique {
    let adjustedLogic = raw.logic_score;
    if (raw.has_ambiguity) {
      adjustedLogic *= 0.85;
    }

    let baseScore =
      raw.adr_score * 0.5 +
      adjustedLogic * 0.3 +
      raw.efficiency_score * 0.2;

    const citedAdrViolations = raw.issues.filter(
      (i) => i.issue_type === 'ADR' && i.citation && i.citation.trim().length > 0
    );
    if (citedAdrViolations.length > 0) {
      baseScore *= 0.6;
    }

    const tightness_score = Math.max(0, Math.min(1, baseScore));
    return { ...raw, tightness_score };
  }

  isRegressing(currentScore: number, history: ReviewIteration[]): boolean {
    if (history.length === 0) return false;
    const bestScore = Math.max(...history.map((h) => h.score));
    return currentScore < bestScore - this.config.epsilon;
  }

  isOscillating(history: ReviewIteration[]): boolean {
    if (history.length < 3) return false;
    const latest = history[history.length - 1].score;
    const twoBack = history[history.length - 3].score;
    return Math.abs(latest - twoBack) < this.config.epsilon;
  }

  getBest(history: ReviewIteration[]): ReviewIteration | undefined {
    if (history.length === 0) return undefined;
    return history.reduce((best, current) => (current.score > best.score ? current : best));
  }
}
