/**
 * Milestone YOLO orchestrator — core logic.
 *
 * Exports:
 *   - extractSuitability(specPath) — reads SUITABILITY from a command spec
 *   - SUITABILITY_MODEL_MAP — maps 8 SUITABILITY values to Claude model IDs
 *   - filterUnshippedPhases(phases) — removes completed phases
 *   - computeMilestoneWaves(roadmapPath) — chains parse → filter → graph → waves
 *   - computePipelineMaxSuitability(modelOverride?) — max SUITABILITY across pipeline
 *   - assignPhaseModels(phases, modelOverride?) — model assignment per phase
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RoadmapPhase } from '../../../core/explorer/types.js';
import { DependencyGraph } from '../../../core/graph/DependencyGraph.js';
import { WaveEngine } from '../../../core/graph/WaveEngine.js';
import { RoadmapParser } from '../../../core/explorer/RoadmapParser.js';
import type { WaveResult } from '../../../core/graph/types.js';

/** All SUITABILITY values actually used in command specs (8 values).
 *  Note: STRATEGIC_PLANNER is a ROLE value, not a SUITABILITY value — excluded. */
export type CommandSuitability =
  | 'BEST_REASONING' | 'BEST_EXECUTION'
  | 'BEST_BALANCED' | 'FASTEST' | 'CHEAPEST'
  | 'DETERMINISTIC_CODE' | 'TIER_1' | 'UTILITY';

/** Maps SUITABILITY values to Claude model IDs.
 *  [H:C5-2] Hardcoded Claude models — model dispatch is a non-critical optimization.
 *  Override with --model flag for different providers. */
export const SUITABILITY_MODEL_MAP: Record<CommandSuitability, string> = {
  BEST_REASONING: 'claude-opus-4-6',
  BEST_EXECUTION: 'claude-sonnet-4-20250514',
  BEST_BALANCED: 'claude-sonnet-4-20250514',
  TIER_1: 'claude-sonnet-4-20250514',
  FASTEST: 'claude-sonnet-4-20250514',
  DETERMINISTIC_CODE: 'claude-sonnet-4-20250514',
  CHEAPEST: 'claude-haiku-3-20250414',
  UTILITY: 'claude-haiku-3-20250414',
};

/**
 * Extract SUITABILITY value from a command spec's <capability> section.
 * Returns undefined if file does not exist, is unreadable, or value not found.
 * [H:C3-4] Wraps readFileSync in try-catch for robustness.
 */
export function extractSuitability(specPath: string): CommandSuitability | undefined {
  try {
    if (!existsSync(specPath)) return undefined;
    const content = readFileSync(specPath, 'utf-8');
    const match = content.match(/SUITABILITY:\s*(\S+)/);
    if (!match) return undefined;
    const value = match[1] as CommandSuitability;
    return value in SUITABILITY_MODEL_MAP ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Filter out shipped/completed phases.
 * Returns only phases where completed === false.
 */
export function filterUnshippedPhases(phases: RoadmapPhase[]): RoadmapPhase[] {
  return phases.filter(p => !p.completed);
}

/**
 * Compute waves for unshipped phases in a milestone's ROADMAP.md.
 * Chains: parse → filter → graph → wave computation.
 */
export function computeMilestoneWaves(roadmapPath: string): WaveResult {
  const parseResult = RoadmapParser.parseFile(roadmapPath);
  const unshipped = filterUnshippedPhases(parseResult.phases);
  if (unshipped.length === 0) {
    return { waves: [], criticalPath: [], totalWaves: 0, maxParallelism: 0, totalPhases: 0 };
  }
  // Remove dependency edges pointing to shipped phases (they're satisfied)
  const shippedNumbers = new Set(parseResult.phases.filter(p => p.completed).map(p => p.number));
  const adjusted = unshipped.map(p => ({
    ...p,
    dependsOn: p.dependsOn.filter(d => !shippedNumbers.has(d)),
  }));
  const graph = DependencyGraph.fromPhases(adjusted, { strict: false }, parseResult.warnings);
  return WaveEngine.computeWaves(graph);
}

/** Phase-level model assignment based on most demanding pipeline step. */
export interface PhaseModelAssignment {
  phaseNumber: number;
  phaseName: string;
  suitability: CommandSuitability;
  model: string;
}

/** The 6-step Phase YOLO pipeline command spec paths (discuss through execute). */
const PHASE_PIPELINE_SPECS = [
  'packages/core/commands/sn/phase/1-discuss.md',
  'packages/core/commands/sn/phase/3-research.md',
  'packages/core/commands/sn/phase/4-plan.md',
  'packages/core/commands/sn/phase/5-assess-plan.md',
  'packages/core/commands/sn/phase/6-freeze-plan.md',
  'packages/core/commands/sn/phase/7-execute.md',
];

/** SUITABILITY tier ordering — higher index = more demanding. [H:C1-1] Removed STRATEGIC_PLANNER (not a SUITABILITY value). */
const SUITABILITY_TIER_ORDER: CommandSuitability[] = [
  'UTILITY', 'CHEAPEST', 'FASTEST', 'DETERMINISTIC_CODE',
  'TIER_1', 'BEST_BALANCED', 'BEST_EXECUTION', 'BEST_REASONING',
];

/**
 * Compute the most demanding SUITABILITY across all pipeline step command specs.
 * Falls back to BEST_REASONING if any spec cannot be read.
 */
export function computePipelineMaxSuitability(modelOverride?: string): { suitability: CommandSuitability; model: string } {
  if (modelOverride) {
    return { suitability: 'BEST_REASONING', model: modelOverride };
  }

  let maxIdx = -1;
  let maxSuit: CommandSuitability = 'BEST_REASONING';

  for (const specPath of PHASE_PIPELINE_SPECS) {
    const resolved = resolve(process.cwd(), specPath);
    const suit = extractSuitability(resolved);
    if (!suit) continue;
    const idx = SUITABILITY_TIER_ORDER.indexOf(suit);
    if (idx > maxIdx) {
      maxIdx = idx;
      maxSuit = suit;
    }
  }

  return { suitability: maxSuit, model: SUITABILITY_MODEL_MAP[maxSuit] };
}

/**
 * Assign a model to each phase based on the pipeline's max SUITABILITY.
 * If --model flag is provided, all phases get that model.
 */
export function assignPhaseModels(
  phases: { number: number; name: string }[],
  modelOverride?: string,
): PhaseModelAssignment[] {
  const { suitability, model } = computePipelineMaxSuitability(modelOverride);
  return phases.map(p => ({
    phaseNumber: p.number,
    phaseName: p.name,
    suitability,
    model,
  }));
}
