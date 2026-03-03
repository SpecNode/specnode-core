/**
 * Phase Mode Enforcement type definitions.
 * 7-mode lifecycle: SCOPED -> RESEARCHED -> PLANNED -> AUDITED -> EXECUTING -> VERIFIED -> RETROSPECTED
 */

/** Ordered lifecycle modes. Index position determines progression order. */
export const LIFECYCLE_MODES = [
  'SCOPED',
  'RESEARCHED',
  'PLANNED',
  'AUDITED',
  'EXECUTING',
  'VERIFIED',
  'RETROSPECTED',
] as const;

export type LifecycleMode = typeof LIFECYCLE_MODES[number];

/** Gate requirements: which mode a command requires before it can run. */
export const GATE_REQUIREMENTS: Record<string, LifecycleMode[]> = {
  'phase-plan': ['SCOPED', 'RESEARCHED'],
  'phase-execute': ['PLANNED', 'AUDITED'],
  'phase-verify': ['EXECUTING'],
  'phase-transition': ['VERIFIED'],
};

/** Row from the phase_lifecycle event-sourced table. */
export interface PhaseLifecycleRow {
  id: number;
  phase_number: number;
  mode: LifecycleMode;
  triggered_by: string;
  metadata: string | null;
  transitioned_at: string;
}

/** Row from the skipped_modes audit table. */
export interface SkippedModeRow {
  id: number;
  phase_number: number;
  skipped_mode: string;
  command: string;
  reason: string;
  skipped_at: string;
}

/** Result of a gate check operation. */
export interface GateCheckResult {
  allowed: boolean;
  currentMode: LifecycleMode | null;
  requiredModes: LifecycleMode[];
  message: string;
  autoInitialized?: boolean;
}

/** Hook descriptor returned as part of TransitionResult. */
export interface HookDescriptor {
  name: string;
  description: string;
  targetMode: LifecycleMode;
  optional: boolean;
}

/** Result of recording a mode transition. */
export interface TransitionResult {
  success: boolean;
  previousMode: LifecycleMode | null;
  newMode: LifecycleMode;
  phaseNumber: number;
  hooks: HookDescriptor[];
  message: string;
}

/** Hook definitions for each target mode. */
export const MODE_HOOKS: Record<LifecycleMode, HookDescriptor[]> = {
  SCOPED: [],
  RESEARCHED: [],
  PLANNED: [
    {
      name: 'bom-validation',
      description: 'Validate infrastructure_bom section exists in PLAN.md',
      targetMode: 'PLANNED',
      optional: false,
    },
  ],
  AUDITED: [],
  EXECUTING: [
    {
      name: 'risk-gate-check',
      description: 'Run risk assessment before execution begins (Phase 22)',
      targetMode: 'EXECUTING',
      optional: true,
    },
  ],
  VERIFIED: [],
  RETROSPECTED: [
    {
      name: 'lesson-generation',
      description: 'Generate LESSONS.md via LessonExtractor',
      targetMode: 'RETROSPECTED',
      optional: false,
    },
  ],
};

/** Human-readable mode display names. */
export const MODE_DISPLAY_NAMES: Record<LifecycleMode, string> = {
  SCOPED: 'Scoped',
  RESEARCHED: 'Researched',
  PLANNED: 'Planned',
  AUDITED: 'Audited',
  EXECUTING: 'Executing',
  VERIFIED: 'Verified',
  RETROSPECTED: 'Retrospected',
};

/** Next-step guidance for each mode. */
export const MODE_NEXT_STEPS: Record<LifecycleMode, string> = {
  SCOPED: 'Run `sn phase plan {N}` to create a plan',
  RESEARCHED: 'Run `sn phase plan {N}` to create a plan',
  PLANNED: 'Run `sn phase execute {N}` to start building',
  AUDITED: 'Run `sn phase execute {N}` to start building',
  EXECUTING: 'Run `sn phase verify {N}` to validate',
  VERIFIED: 'Run `sn phase transition {N}` to ship',
  RETROSPECTED: 'Phase complete',
};
