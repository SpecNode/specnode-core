import type { DagNode } from '../StateManager.js';
import type { RepomapEntry } from '../mapper/types.js';

export interface RoadmapPhase {
  number: number;
  name: string;
  completed: boolean;
  goal: string;
  dependsOn: number[];
  featureSlug: string;
  featureNumber: number | null;
  successCriteria: string[];
  milestone: string;
  planCount: string;
  status: string;
}

export interface PhaseInfo {
  id: string;
  milestoneId: string;
  name: string;
  status: string;
  tightnessScore: number | null;
  reviewMetadata: string | null;
  nodeCount: number;
  successCount: number;
  failedCount: number;
  pendingCount: number;
}

export interface MilestoneInfo {
  id: string;
  projectId: string;
  name: string;
  status: string;
  phaseCount: number;
  completedPhaseCount: number;
}

export interface HealthMetrics {
  phaseCompletionRate: number;
  dagSuccessRate: number;
  testCoverageRate: number;
  stalePhaseCount: number;
  budgetHealth: number;
  compositeScore: number;
  ratingBand: 'Excellent' | 'Healthy' | 'Attention' | 'Unhealthy';
}

export interface ProjectSnapshot {
  project: { id: string; name: string; createdAt: string } | null;
  milestones: MilestoneInfo[];
  phases: PhaseInfo[];
  dagNodes: DagNode[];
  roadmapPhases: RoadmapPhase[];
  healthMetrics: HealthMetrics | null;
  repomapEntries: RepomapEntry[] | null;
  warnings: string[];
  loadedAt: number;
}

export type ExplorerView = 'home' | 'phases' | 'detail' | 'health' | 'tree' | 'activity' | 'roadmap' | 'agents';

export interface ActivityEntry {
  timestamp: number;
  type: 'discuss' | 'plan' | 'execute' | 'verify' | 'ship';
  phaseNumber: number;
  description: string;
}

export interface AgentRunInfo {
  id: string;
  name: string;
  model: string;
  provider: string;
  strategy: string;
  status: string;
  durationMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: string;
  error: string | null;
}

export interface MoaRunInfo {
  id: string;
  status: string;
  layerCount: number;
  totalProposals: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number | null;
  createdAt: string;
}

export interface SkillEntry {
  name: string;
  description: string;
}

export type FocusZone = 'sidebar' | 'main';
