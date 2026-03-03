/**
 * LifecycleManager — Phase Mode Enforcement Engine
 *
 * Instance class with injected StateManager. Enforces the 7-mode lifecycle
 * state machine: SCOPED -> RESEARCHED -> PLANNED -> AUDITED -> EXECUTING -> VERIFIED -> RETROSPECTED.
 *
 * Key operations:
 *   - checkGate(): Validates current mode meets prerequisite for a command
 *   - recordTransition(): Records a mode transition with hook descriptors
 *   - getCurrentMode(): Returns the current mode for a phase
 *   - logBypass(): Records a force-bypass in skipped_modes table
 *
 * Event-sourced design: each transition is an append-only row in phase_lifecycle.
 * Current mode = most recent row per phase (ORDER BY transitioned_at DESC, id DESC LIMIT 1).
 * Forward-only transitions enforced via LIFECYCLE_MODES index comparison.
 *
 * Concurrency note: SQLite's write lock serializes concurrent INSERTs.
 * Duplicate SCOPED auto-init rows are harmless — getCurrentMode returns by MAX(id).
 */

import type { StateManager } from '../StateManager.js';
import {
  LIFECYCLE_MODES,
  GATE_REQUIREMENTS,
  MODE_HOOKS,
  type LifecycleMode,
  type GateCheckResult,
  type TransitionResult,
  type HookDescriptor,
} from './types.js';

export class LifecycleManager {
  private stateManager: StateManager;

  constructor(stateManager: StateManager) {
    this.stateManager = stateManager;
  }

  /**
   * Get the current lifecycle mode for a phase.
   * Returns null if no lifecycle record exists.
   */
  getCurrentMode(phaseNumber: number): LifecycleMode | null {
    const row = this.stateManager.getCurrentLifecycleMode(phaseNumber);
    if (!row) return null;
    return row.mode as LifecycleMode;
  }

  /**
   * Check if a command is allowed to run for a given phase.
   *
   * If no lifecycle record exists, auto-creates SCOPED (triggered_by: 'auto-init').
   * Returns GateCheckResult with allowed/blocked status and human-readable message.
   *
   * @param phaseNumber - The phase number to check
   * @param commandName - The command key in GATE_REQUIREMENTS (e.g., 'phase-plan')
   * @param options - Optional force/reason for bypass
   */
  checkGate(
    phaseNumber: number,
    commandName: string,
    options?: { force?: boolean; reason?: string }
  ): GateCheckResult {
    const requiredModes = GATE_REQUIREMENTS[commandName];
    if (!requiredModes) {
      // Command has no gate requirement — always allowed
      return {
        allowed: true,
        currentMode: this.getCurrentMode(phaseNumber),
        requiredModes: [],
        message: `Command '${commandName}' has no lifecycle gate.`,
      };
    }

    let currentMode = this.getCurrentMode(phaseNumber);
    let autoInitialized = false;

    // Auto-create SCOPED if no lifecycle record exists
    // Note: Duplicate SCOPED inserts from concurrent access are harmless —
    // getCurrentMode returns by MAX(id), and SQLite serializes writes.
    if (currentMode === null) {
      this.stateManager.insertLifecycleTransition({
        phase_number: phaseNumber,
        mode: 'SCOPED',
        triggered_by: 'auto-init',
        metadata: JSON.stringify({ reason: 'No lifecycle record found, auto-initialized' }),
      });
      currentMode = 'SCOPED';
      autoInitialized = true;
    }

    // Check if current mode meets the gate requirement
    const currentIndex = LIFECYCLE_MODES.indexOf(currentMode);
    const allowed = requiredModes.some(
      (required) => currentIndex >= LIFECYCLE_MODES.indexOf(required)
    );

    if (allowed) {
      return {
        allowed: true,
        currentMode,
        requiredModes,
        message: `Phase ${phaseNumber} is at ${currentMode} — gate passed for '${commandName}'.`,
        autoInitialized,
      };
    }

    // Check for force bypass
    if (options?.force) {
      if (!options.reason) {
        return {
          allowed: false,
          currentMode,
          requiredModes,
          message: `Error: --force requires --reason. Usage: --force --reason "justification for bypassing ${requiredModes.join('/')} gate"`,
        };
      }

      // Log the bypass
      this.stateManager.insertSkippedMode({
        phase_number: phaseNumber,
        skipped_mode: requiredModes.join(','),
        command: commandName,
        reason: options.reason,
      });

      return {
        allowed: true,
        currentMode,
        requiredModes,
        message: `Warning: Phase ${phaseNumber} is at ${currentMode} (requires ${requiredModes.join('/')}). Force bypass logged: "${options.reason}"`,
        autoInitialized,
      };
    }

    // Blocked
    const nextStep = requiredModes[0] === 'SCOPED'
      ? `Ensure the phase directory exists in .planning/phases/`
      : `Complete the ${requiredModes[0]} step first`;

    return {
      allowed: false,
      currentMode,
      requiredModes,
      message: [
        `Error: Phase ${phaseNumber} is at ${currentMode} but '${commandName}' requires ${requiredModes.join(' or ')}.`,
        `  Current mode: ${currentMode}`,
        `  Required: ${requiredModes.join(' or ')}`,
        `  Next step: ${nextStep}`,
        `  Override: --force --reason "your justification"`,
      ].join('\n'),
    };
  }

  /**
   * Record a mode transition for a phase.
   *
   * Validates:
   *   1. The new mode is a valid LifecycleMode
   *   2. The transition is forward-only (new mode index > current mode index)
   *   3. Idempotent: transitioning to the current mode is a no-op (returns success)
   *
   * Concurrency: SQLite write lock serializes concurrent calls. Forward-only
   * check + insert is effectively atomic for single-connection access.
   */
  recordTransition(
    phaseNumber: number,
    newMode: LifecycleMode,
    triggeredBy: string,
    metadata?: Record<string, unknown>
  ): TransitionResult {
    // Validate mode is valid
    const newIndex = LIFECYCLE_MODES.indexOf(newMode);
    if (newIndex === -1) {
      return {
        success: false,
        previousMode: this.getCurrentMode(phaseNumber),
        newMode,
        phaseNumber,
        hooks: [],
        message: `Error: '${newMode}' is not a valid lifecycle mode. Valid modes: ${LIFECYCLE_MODES.join(', ')}`,
      };
    }

    const currentMode = this.getCurrentMode(phaseNumber);
    const currentIndex = currentMode ? LIFECYCLE_MODES.indexOf(currentMode) : -1;

    // Idempotent: same mode = no-op
    if (currentMode === newMode) {
      return {
        success: true,
        previousMode: currentMode,
        newMode,
        phaseNumber,
        hooks: [],
        message: `Phase ${phaseNumber} is already at ${newMode}. No transition needed.`,
      };
    }

    // Forward-only check
    if (currentIndex >= newIndex) {
      return {
        success: false,
        previousMode: currentMode,
        newMode,
        phaseNumber,
        hooks: [],
        message: `Error: Cannot transition Phase ${phaseNumber} backward from ${currentMode} to ${newMode}. Lifecycle is forward-only.`,
      };
    }

    // Record the transition
    this.stateManager.insertLifecycleTransition({
      phase_number: phaseNumber,
      mode: newMode,
      triggered_by: triggeredBy,
      metadata: metadata ? JSON.stringify(metadata) : null,
    });

    // Get hooks for the new mode
    const hooks: HookDescriptor[] = MODE_HOOKS[newMode] || [];

    return {
      success: true,
      previousMode: currentMode,
      newMode,
      phaseNumber,
      hooks,
      message: `Phase ${phaseNumber} transitioned from ${currentMode ?? 'none'} to ${newMode}.${hooks.length > 0 ? ` ${hooks.length} hook(s) available.` : ''}`,
    };
  }

  /**
   * Get lifecycle history for a phase (all transition events).
   */
  getHistory(phaseNumber: number): Array<{
    id: number; phase_number: number; mode: string;
    triggered_by: string; metadata: string | null; transitioned_at: string;
  }> {
    return this.stateManager.getLifecycleHistory(phaseNumber);
  }

  /**
   * Get all current modes across all phases.
   */
  getAllCurrentModes(): Array<{ phase_number: number; mode: string; transitioned_at: string }> {
    return this.stateManager.getAllCurrentModes();
  }

  /**
   * Get all skipped mode records.
   */
  getSkippedModes(phaseNumber?: number): Array<{
    id: number; phase_number: number; skipped_mode: string;
    command: string; reason: string; skipped_at: string;
  }> {
    return this.stateManager.getSkippedModes(phaseNumber);
  }

  /**
   * Check if a mode index is at or past a given threshold.
   * Utility for external callers that need mode comparison.
   */
  static modeAtOrPast(current: LifecycleMode, threshold: LifecycleMode): boolean {
    return LIFECYCLE_MODES.indexOf(current) >= LIFECYCLE_MODES.indexOf(threshold);
  }
}
