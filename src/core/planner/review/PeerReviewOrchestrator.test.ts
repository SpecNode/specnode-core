import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PeerReviewOrchestrator } from './PeerReviewOrchestrator.js';
import type { ConfigManager, PeerReviewConfig } from '../../connectivity/ConfigManager.js';
import type { CostBreaker } from '../../connectivity/CostBreaker.js';
import type { PlanEngine } from '../PlanEngine.js';
import type { Critic } from './Critic.js';
import type { ScoreArbitrator } from './ScoreArbitrator.js';
import type { Critique, RawCritiqueOutput, ReviewIteration } from './types.js';
import type { PlanNodeSchema } from '../schema.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeNode(id = 'node-01'): PlanNodeSchema {
  return {
    id,
    title: `Node ${id}`,
    node_type: 'implementation',
    command: 'echo "hello"',
  } as PlanNodeSchema;
}

function makeRawCritique(overrides: Partial<RawCritiqueOutput> = {}): RawCritiqueOutput {
  return {
    adr_score: 0.9,
    logic_score: 0.8,
    efficiency_score: 0.7,
    has_ambiguity: false,
    issues: [],
    ...overrides,
  };
}

function makeCritique(score: number): Critique {
  return { ...makeRawCritique(), tightness_score: score };
}

function makeConfigManager(overrides: Partial<PeerReviewConfig> = {}): ConfigManager {
  const defaults: PeerReviewConfig = {
    max_rounds: 3,
    success_threshold: 0.95,
    cost_efficiency_gate: 0.85,
    cost_ratio_limit: 0.5,
    epsilon: 0.001,
    ...overrides,
  };
  return { getPeerReviewConfig: vi.fn().mockReturnValue(defaults) } as never;
}

function makeCostBreaker(overrides: {
  spentUsd?: number;
  budgetAllowed?: boolean;
}= {}): CostBreaker {
  const { spentUsd = 0, budgetAllowed = true } = overrides;
  return {
    getSpentUsd: vi.fn().mockReturnValue(spentUsd),
    checkBudget: vi.fn().mockReturnValue({ allowed: budgetAllowed, remaining: 1 }),
  } as never;
}

function makeCritic(scores: number[]): Critic {
  const fn = vi.fn();
  for (const s of scores) {
    fn.mockResolvedValueOnce(makeCritique(s));
  }
  return { evaluate: fn } as never;
}

function makeArbitrator(): ScoreArbitrator {
  return {
    calculate: vi.fn((raw: RawCritiqueOutput) => ({ ...raw, tightness_score: 0 })),
    isRegressing: vi.fn().mockReturnValue(false),
    isOscillating: vi.fn().mockReturnValue(false),
    getBest: vi.fn((history: ReviewIteration[]) =>
      history.length === 0
        ? undefined
        : history.reduce((best, cur) => (cur.score > best.score ? cur : best)),
    ),
  } as never;
}

function makePlanEngine(): PlanEngine {
  return {
    refine: vi.fn().mockResolvedValue({ nodes: [makeNode('refined-01')] }),
  } as never;
}

function buildOrchestrator(overrides: {
  critic?: Critic;
  arbitrator?: ScoreArbitrator;
  planEngine?: PlanEngine;
  configManager?: ConfigManager;
  costBreaker?: CostBreaker;
} = {}): PeerReviewOrchestrator {
  return new PeerReviewOrchestrator({
    critic: overrides.critic ?? makeCritic([0.96]),
    arbitrator: overrides.arbitrator ?? makeArbitrator(),
    planEngine: overrides.planEngine ?? makePlanEngine(),
    configManager: overrides.configManager ?? makeConfigManager(),
    costBreaker: overrides.costBreaker ?? makeCostBreaker(),
  });
}

// ---------------------------------------------------------------------------
// PeerReviewOrchestrator
// ---------------------------------------------------------------------------

describe('PeerReviewOrchestrator', () => {
  const PLAN = [makeNode()];
  const REQ = 'test requirement';
  const PHASE = 'phase-10';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // -----------------------------------------------------------------------
  // Happy path
  // -----------------------------------------------------------------------

  it('terminates with success when round 1 score >= threshold', async () => {
    const orch = buildOrchestrator({ critic: makeCritic([0.96]) });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('success');
    expect(result.bestScore).toBe(0.96);
    expect(result.history).toHaveLength(1);
  });

  // -----------------------------------------------------------------------
  // Multi-round convergence
  // -----------------------------------------------------------------------

  it('runs multiple rounds and succeeds on round 3', async () => {
    const critic = makeCritic([0.8, 0.9, 0.96]);
    const orch = buildOrchestrator({ critic });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('success');
    expect(result.bestScore).toBe(0.96);
    expect(result.history).toHaveLength(3);
  });

  // -----------------------------------------------------------------------
  // Regression
  // -----------------------------------------------------------------------

  it('terminates with regression when score drops', async () => {
    const critic = makeCritic([0.9, 0.7]);
    const arbitrator = makeArbitrator();
    // First call (after round 1 history check): not regressing
    // Second call (after round 2): regressing
    (arbitrator.isRegressing as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const orch = buildOrchestrator({ critic, arbitrator });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('regression');
    expect(result.history).toHaveLength(2);
    // Returns best plan from round 1 (via getBest on previous history)
    expect(result.bestScore).toBe(0.9);
  });

  // -----------------------------------------------------------------------
  // Oscillation
  // -----------------------------------------------------------------------

  it('terminates with oscillation when scores bounce', async () => {
    const critic = makeCritic([0.9, 0.8, 0.9]);
    const arbitrator = makeArbitrator();
    // isOscillating: false, false, true (only triggers on 3rd round)
    (arbitrator.isOscillating as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const orch = buildOrchestrator({ critic, arbitrator });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('oscillation');
    expect(result.history).toHaveLength(3);
  });

  // -----------------------------------------------------------------------
  // Budget exhaustion
  // -----------------------------------------------------------------------

  it('terminates with budget when checkBudget returns allowed=false', async () => {
    const critic = makeCritic([0.8, 0.85]);
    const costBreaker = makeCostBreaker();
    // Allow first round, deny second
    (costBreaker.checkBudget as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce({ allowed: true, remaining: 1 })
      .mockReturnValueOnce({ allowed: false, remaining: 0 });
    const orch = buildOrchestrator({ critic, costBreaker });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('budget');
  });

  // -----------------------------------------------------------------------
  // Cost efficiency gate
  // -----------------------------------------------------------------------

  it('terminates with cost_efficiency when avgCost > initialCost * ratio_limit AND score > gate', async () => {
    // Need at least 2 rounds for the cost efficiency check to fire (round 1 sets initialRoundCost)
    const critic = makeCritic([0.87, 0.88]);
    const costBreaker = makeCostBreaker();
    // Simulate rising cost: round 1 spend=0→0.01 (cost=0.01), round 2 spend=0.01→0.05 (cost=0.04)
    // avgCost = (0.01+0.04)/2 = 0.025 > 0.01*0.5 = 0.005 AND score 0.88 > gate 0.85
    (costBreaker.getSpentUsd as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(0)      // round 1 start
      .mockReturnValueOnce(0.01)   // round 1 end
      .mockReturnValueOnce(0.01)   // round 2 start
      .mockReturnValueOnce(0.05);  // round 2 end
    const orch = buildOrchestrator({ critic, costBreaker });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('cost_efficiency');
  });

  // -----------------------------------------------------------------------
  // Max rounds
  // -----------------------------------------------------------------------

  it('terminates with max_rounds when no early exit fires', async () => {
    const critic = makeCritic([0.8, 0.82, 0.84]);
    const orch = buildOrchestrator({
      critic,
      configManager: makeConfigManager({ max_rounds: 3 }),
    });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('max_rounds');
    expect(result.history).toHaveLength(3);
  });

  // -----------------------------------------------------------------------
  // Critic error
  // -----------------------------------------------------------------------

  it('terminates with error when critic.evaluate throws', async () => {
    const critic = { evaluate: vi.fn().mockRejectedValue(new Error('LLM timeout')) } as never;
    const orch = buildOrchestrator({ critic });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('error');
    expect(result.errorMessage).toContain('LLM timeout');
    // With no history, bestPlan falls back to currentPlan
    expect(result.bestPlan).toEqual(PLAN);
  });

  // -----------------------------------------------------------------------
  // Refine error
  // -----------------------------------------------------------------------

  it('terminates with error when planEngine.refine throws', async () => {
    const critic = makeCritic([0.8]);
    const planEngine = makePlanEngine();
    (planEngine.refine as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('Refine failed'),
    );
    const orch = buildOrchestrator({ critic, planEngine });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    expect(result.termination).toBe('error');
    expect(result.errorMessage).toContain('Refine failed');
    // Returns best plan from history (round 1)
    expect(result.history).toHaveLength(1);
  });

  // -----------------------------------------------------------------------
  // Events
  // -----------------------------------------------------------------------

  describe('events', () => {
    it('emits review:iteration each round with correct payload', async () => {
      const critic = makeCritic([0.8, 0.96]);
      const orch = buildOrchestrator({ critic });
      const iterationSpy = vi.fn();
      orch.on('review:iteration', iterationSpy);

      await orch.runLoop(PLAN, REQ, PHASE);

      expect(iterationSpy).toHaveBeenCalledTimes(2);
      const firstCall = iterationSpy.mock.calls[0][0];
      expect(firstCall).toHaveProperty('round', 1);
      expect(firstCall).toHaveProperty('score', 0.8);
      expect(firstCall).toHaveProperty('critique');
      expect(firstCall).toHaveProperty('costUsd');
      expect(firstCall).toHaveProperty('totalRounds', 3);
    });

    it('emits review:convergence on termination', async () => {
      const orch = buildOrchestrator({ critic: makeCritic([0.96]) });
      const convergenceSpy = vi.fn();
      orch.on('review:convergence', convergenceSpy);

      await orch.runLoop(PLAN, REQ, PHASE);

      expect(convergenceSpy).toHaveBeenCalledOnce();
      expect(convergenceSpy.mock.calls[0][0]).toHaveProperty('termination', 'success');
    });

    it('emits review:regressed on regression', async () => {
      const critic = makeCritic([0.9, 0.7]);
      const arbitrator = makeArbitrator();
      (arbitrator.isRegressing as ReturnType<typeof vi.fn>)
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(true);
      const orch = buildOrchestrator({ critic, arbitrator });
      const regressedSpy = vi.fn();
      orch.on('review:regressed', regressedSpy);

      await orch.runLoop(PLAN, REQ, PHASE);

      expect(regressedSpy).toHaveBeenCalledOnce();
      const payload = regressedSpy.mock.calls[0][0];
      expect(payload).toHaveProperty('round', 2);
      expect(payload).toHaveProperty('score', 0.7);
      expect(payload).toHaveProperty('bestScore', 0.9);
    });
  });

  // -----------------------------------------------------------------------
  // Cost accumulation
  // -----------------------------------------------------------------------

  it('totalCostUsd sums correctly across rounds', async () => {
    const critic = makeCritic([0.8, 0.96]);
    const costBreaker = makeCostBreaker();
    // Round 1: 0→0.05 (cost=0.05); Round 2: 0.05→0.12 (cost=0.07)
    (costBreaker.getSpentUsd as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.05)
      .mockReturnValueOnce(0.05)
      .mockReturnValueOnce(0.12);
    const orch = buildOrchestrator({ critic, costBreaker });
    const result = await orch.runLoop(PLAN, REQ, PHASE);

    // totalCost = 0.05 (round 1, added at refine) + 0.07 (round 2, added at success)
    expect(result.totalCostUsd).toBeCloseTo(0.12, 5);
  });

  // -----------------------------------------------------------------------
  // Deep copy (mutation safety)
  // -----------------------------------------------------------------------

  it('stores deep copy of plan in history (mutation safety)', async () => {
    const mutablePlan = [makeNode('mut-01')];
    const critic = makeCritic([0.96]);
    const orch = buildOrchestrator({ critic });
    const result = await orch.runLoop(mutablePlan, REQ, PHASE);

    // Mutate original plan after the run
    mutablePlan[0].id = 'MUTATED';

    // The plan stored in history should not have been affected
    expect(result.history[0].plan[0].id).toBe('mut-01');
  });
});
