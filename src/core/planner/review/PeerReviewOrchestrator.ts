import { EventEmitter } from 'events';
import type { ConfigManager, PeerReviewConfig } from '../../connectivity/ConfigManager.js';
import type { CostBreaker } from '../../connectivity/CostBreaker.js';
import type { PlanEngine } from '../PlanEngine.js';
import type { PlanNodeSchema } from '../schema.js';
import type { Critic } from './Critic.js';
import type { ScoreArbitrator } from './ScoreArbitrator.js';
import type { Critique, PeerReviewResult, ReviewIteration } from './types.js';

/** Per-round timeout in milliseconds. Prevents indefinite hangs from provider timeouts. */
const ROUND_TIMEOUT_MS = 120_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`[PeerReviewOrchestrator] ${label} timed out after ${ms}ms`)),
      ms
    );
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

export interface PeerReviewOrchestratorOptions {
  critic: Critic;
  arbitrator: ScoreArbitrator;
  planEngine: PlanEngine;
  configManager: ConfigManager;
  costBreaker: CostBreaker;
}

export class PeerReviewOrchestrator extends EventEmitter {
  private readonly critic: Critic;
  private readonly arbitrator: ScoreArbitrator;
  private readonly planEngine: PlanEngine;
  private readonly config: PeerReviewConfig;
  private readonly costBreaker: CostBreaker;

  constructor(options: PeerReviewOrchestratorOptions) {
    super();
    this.critic = options.critic;
    this.arbitrator = options.arbitrator;
    this.planEngine = options.planEngine;
    this.config = options.configManager.getPeerReviewConfig();
    this.costBreaker = options.costBreaker;
  }

  async runLoop(
    initialPlan: PlanNodeSchema[],
    requirement: string,
    phaseId: string,
    contextContent?: string
  ): Promise<PeerReviewResult> {
    const history: ReviewIteration[] = [];
    let currentPlan = initialPlan;
    let totalCostUsd = 0;
    let initialRoundCost = 0;

    for (let round = 1; round <= this.config.max_rounds; round++) {
      const roundStartSpend = this.costBreaker.getSpentUsd();

      let critique: Critique;
      try {
        critique = await withTimeout(
          this.critic.evaluate(currentPlan, {
            modelOverride: this.config.critic_model,
          }),
          ROUND_TIMEOUT_MS,
          `Critic evaluate (round ${round})`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        process.stderr.write(`[PeerReviewOrchestrator] Critic evaluate failed: ${msg}\n`);
        const best = this.arbitrator.getBest(history);
        const result: PeerReviewResult = {
          bestPlan: best ? best.plan : currentPlan,
          bestScore: best ? best.score : 0,
          history,
          termination: 'error',
          totalCostUsd,
          errorMessage: msg,
        };
        this.emit('review:convergence', result);
        return result;
      }

      const score = critique.tightness_score;
      const roundCost = this.costBreaker.getSpentUsd() - roundStartSpend;

      const iteration: ReviewIteration = {
        round,
        plan: JSON.parse(JSON.stringify(currentPlan)) as PlanNodeSchema[],
        critique,
        score,
        costUsd: roundCost,
      };
      history.push(iteration);

      this.emit('review:iteration', {
        round,
        score,
        critique,
        costUsd: roundCost,
        totalRounds: this.config.max_rounds,
      });

      if (score >= this.config.success_threshold) {
        totalCostUsd += roundCost;
        const result: PeerReviewResult = {
          bestPlan: currentPlan,
          bestScore: score,
          history,
          termination: 'success',
          totalCostUsd,
        };
        this.emit('review:convergence', result);
        return result;
      }

      const previousHistory = history.slice(0, -1);
      if (this.arbitrator.isRegressing(score, previousHistory)) {
        const best = this.arbitrator.getBest(previousHistory)!;
        totalCostUsd += roundCost;
        const result: PeerReviewResult = {
          bestPlan: best.plan,
          bestScore: best.score,
          history,
          termination: 'regression',
          totalCostUsd,
        };
        this.emit('review:regressed', { round, score, bestScore: best.score });
        this.emit('review:convergence', result);
        return result;
      }

      if (this.arbitrator.isOscillating(history)) {
        const best = this.arbitrator.getBest(history)!;
        totalCostUsd += roundCost;
        const result: PeerReviewResult = {
          bestPlan: best.plan,
          bestScore: best.score,
          history,
          termination: 'oscillation',
          totalCostUsd,
        };
        this.emit('review:convergence', result);
        return result;
      }

      const avgRoundCost = history.reduce((sum, h) => sum + h.costUsd, 0) / history.length;
      const budgetCheck = this.costBreaker.checkBudget(avgRoundCost);
      if (!budgetCheck.allowed) {
        const best = this.arbitrator.getBest(history)!;
        totalCostUsd += roundCost;
        const result: PeerReviewResult = {
          bestPlan: best.plan,
          bestScore: best.score,
          history,
          termination: 'budget',
          totalCostUsd,
        };
        this.emit('review:convergence', result);
        return result;
      }

      if (round === 1) {
        initialRoundCost = roundCost;
      }

      if (
        initialRoundCost > 0 &&
        avgRoundCost > initialRoundCost * this.config.cost_ratio_limit &&
        score > this.config.cost_efficiency_gate
      ) {
        const best = this.arbitrator.getBest(history)!;
        totalCostUsd += roundCost;
        const result: PeerReviewResult = {
          bestPlan: best.plan,
          bestScore: best.score,
          history,
          termination: 'cost_efficiency',
          totalCostUsd,
        };
        this.emit('review:convergence', result);
        return result;
      }

      totalCostUsd += roundCost;

      if (round === this.config.max_rounds) {
        break;
      }

      try {
        const refinedResult = await withTimeout(
          this.planEngine.refine(
            requirement,
            phaseId,
            currentPlan,
            critique,
            contextContent
          ),
          ROUND_TIMEOUT_MS,
          `Plan refine (round ${round})`
        );
        currentPlan = refinedResult.nodes;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        process.stderr.write(`[PeerReviewOrchestrator] Plan refine failed: ${msg}\n`);
        const best = this.arbitrator.getBest(history)!;
        const result: PeerReviewResult = {
          bestPlan: best.plan,
          bestScore: best.score,
          history,
          termination: 'error',
          totalCostUsd,
          errorMessage: msg,
        };
        this.emit('review:convergence', result);
        return result;
      }
    }

    const best = this.arbitrator.getBest(history)!;
    const result: PeerReviewResult = {
      bestPlan: best.plan,
      bestScore: best.score,
      history,
      termination: 'max_rounds',
      totalCostUsd,
    };
    this.emit('review:convergence', result);
    return result;
  }
}
