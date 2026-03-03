import { describe, it, expect, beforeEach } from 'vitest';
import { StateManager } from '../StateManager.js';
import { LifecycleManager } from './LifecycleManager.js';
import { LIFECYCLE_MODES } from './types.js';

describe('LifecycleManager', () => {
  let sm: StateManager;
  let lm: LifecycleManager;

  beforeEach(() => {
    sm = new StateManager(':memory:');
    sm.initialize();
    lm = new LifecycleManager(sm);
  });

  describe('getCurrentMode', () => {
    it('returns null for unknown phase', () => {
      expect(lm.getCurrentMode(99)).toBeNull();
    });

    it('returns most recent mode after transitions', () => {
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'SCOPED', triggered_by: 'test' });
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'RESEARCHED', triggered_by: 'test' });
      expect(lm.getCurrentMode(1)).toBe('RESEARCHED');
    });

    it('returns correct mode for specific phase', () => {
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'SCOPED', triggered_by: 'test' });
      sm.insertLifecycleTransition({ phase_number: 2, mode: 'PLANNED', triggered_by: 'test' });
      expect(lm.getCurrentMode(1)).toBe('SCOPED');
      expect(lm.getCurrentMode(2)).toBe('PLANNED');
    });
  });

  describe('checkGate', () => {
    it('allows command when mode meets requirement', () => {
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'SCOPED', triggered_by: 'test' });
      const result = lm.checkGate(1, 'phase-plan');
      expect(result.allowed).toBe(true);
    });

    it('blocks command when mode is below requirement', () => {
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'SCOPED', triggered_by: 'test' });
      const result = lm.checkGate(1, 'phase-execute');
      expect(result.allowed).toBe(false);
      expect(result.message).toContain('requires');
    });

    it('auto-creates SCOPED when no record exists', () => {
      const result = lm.checkGate(99, 'phase-plan');
      expect(result.allowed).toBe(true);
      expect(result.autoInitialized).toBe(true);
      expect(lm.getCurrentMode(99)).toBe('SCOPED');
    });

    it('allows with force and reason', () => {
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'SCOPED', triggered_by: 'test' });
      const result = lm.checkGate(1, 'phase-execute', { force: true, reason: 'testing' });
      expect(result.allowed).toBe(true);
      expect(result.message).toContain('Force bypass logged');
    });

    it('blocks force without reason', () => {
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'SCOPED', triggered_by: 'test' });
      const result = lm.checkGate(1, 'phase-execute', { force: true });
      expect(result.allowed).toBe(false);
      expect(result.message).toContain('--force requires --reason');
    });

    it('force bypass is logged in skipped_modes', () => {
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'SCOPED', triggered_by: 'test' });
      lm.checkGate(1, 'phase-execute', { force: true, reason: 'testing bypass' });
      const skipped = sm.getSkippedModes(1);
      expect(skipped).toHaveLength(1);
      expect(skipped[0].command).toBe('phase-execute');
      expect(skipped[0].reason).toBe('testing bypass');
    });

    it('allows command with no gate requirement', () => {
      const result = lm.checkGate(1, 'unknown-command');
      expect(result.allowed).toBe(true);
    });

    it('allows when mode exceeds requirement', () => {
      sm.insertLifecycleTransition({ phase_number: 1, mode: 'PLANNED', triggered_by: 'test' });
      const result = lm.checkGate(1, 'phase-plan');
      expect(result.allowed).toBe(true);
    });
  });

  describe('recordTransition', () => {
    it('moves phase forward', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      const result = lm.recordTransition(1, 'RESEARCHED', 'test');
      expect(result.success).toBe(true);
      expect(result.previousMode).toBe('SCOPED');
      expect(result.newMode).toBe('RESEARCHED');
    });

    it('from no record to first mode', () => {
      const result = lm.recordTransition(1, 'SCOPED', 'test');
      expect(result.success).toBe(true);
      expect(result.previousMode).toBeNull();
      expect(result.newMode).toBe('SCOPED');
    });

    it('rejects backward move', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      lm.recordTransition(1, 'RESEARCHED', 'test');
      lm.recordTransition(1, 'PLANNED', 'test');
      const result = lm.recordTransition(1, 'RESEARCHED', 'test');
      expect(result.success).toBe(false);
      expect(result.message).toContain('backward');
    });

    it('is idempotent for same mode', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      const result = lm.recordTransition(1, 'SCOPED', 'test');
      expect(result.success).toBe(true);
      expect(result.message).toContain('already at');
    });

    it('rejects invalid mode', () => {
      const result = lm.recordTransition(1, 'INVALID' as any, 'test');
      expect(result.success).toBe(false);
      expect(result.message).toContain('not a valid');
    });

    it('returns hooks for target mode', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      lm.recordTransition(1, 'RESEARCHED', 'test');
      const result = lm.recordTransition(1, 'PLANNED', 'test');
      expect(result.hooks.length).toBeGreaterThan(0);
      expect(result.hooks[0].name).toBe('bom-validation');
    });

    it('returns empty hooks for SCOPED', () => {
      const result = lm.recordTransition(1, 'SCOPED', 'test');
      expect(result.hooks).toHaveLength(0);
    });

    it('returns risk-gate-check hook for EXECUTING', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      lm.recordTransition(1, 'RESEARCHED', 'test');
      lm.recordTransition(1, 'PLANNED', 'test');
      lm.recordTransition(1, 'AUDITED', 'test');
      const result = lm.recordTransition(1, 'EXECUTING', 'test');
      expect(result.hooks).toHaveLength(1);
      expect(result.hooks[0].name).toBe('risk-gate-check');
      expect(result.hooks[0].optional).toBe(true);
    });
  });

  describe('getHistory', () => {
    it('returns all transitions in order', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      lm.recordTransition(1, 'RESEARCHED', 'test');
      lm.recordTransition(1, 'PLANNED', 'test');
      const history = lm.getHistory(1);
      expect(history).toHaveLength(3);
      expect(history[0].mode).toBe('SCOPED');
      expect(history[2].mode).toBe('PLANNED');
    });
  });

  describe('getAllCurrentModes', () => {
    it('returns latest mode per phase', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      lm.recordTransition(1, 'RESEARCHED', 'test');
      lm.recordTransition(2, 'SCOPED', 'test');
      lm.recordTransition(3, 'SCOPED', 'test');
      lm.recordTransition(3, 'RESEARCHED', 'test');
      lm.recordTransition(3, 'PLANNED', 'test');
      const modes = lm.getAllCurrentModes();
      expect(modes).toHaveLength(3);
      expect(modes.find(m => m.phase_number === 1)?.mode).toBe('RESEARCHED');
      expect(modes.find(m => m.phase_number === 2)?.mode).toBe('SCOPED');
      expect(modes.find(m => m.phase_number === 3)?.mode).toBe('PLANNED');
    });
  });

  describe('static modeAtOrPast', () => {
    it('returns true when at threshold', () => {
      expect(LifecycleManager.modeAtOrPast('PLANNED', 'PLANNED')).toBe(true);
    });

    it('returns true when past threshold', () => {
      expect(LifecycleManager.modeAtOrPast('VERIFIED', 'PLANNED')).toBe(true);
    });

    it('returns false when before threshold', () => {
      expect(LifecycleManager.modeAtOrPast('SCOPED', 'PLANNED')).toBe(false);
    });
  });

  describe('hook behavior', () => {
    it('PLANNED transition returns bom-validation hook', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      lm.recordTransition(1, 'RESEARCHED', 'test');
      const result = lm.recordTransition(1, 'PLANNED', 'test');
      expect(result.success).toBe(true);
      expect(result.hooks).toHaveLength(1);
      expect(result.hooks[0].name).toBe('bom-validation');
      expect(result.hooks[0].optional).toBe(false);
    });

    it('EXECUTING transition returns risk-gate-check hook with optional=true', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      lm.recordTransition(1, 'RESEARCHED', 'test');
      lm.recordTransition(1, 'PLANNED', 'test');
      lm.recordTransition(1, 'AUDITED', 'test');
      const result = lm.recordTransition(1, 'EXECUTING', 'test');
      expect(result.success).toBe(true);
      expect(result.hooks).toHaveLength(1);
      expect(result.hooks[0].name).toBe('risk-gate-check');
      expect(result.hooks[0].optional).toBe(true);
    });

    it('RETROSPECTED transition returns lesson-generation hook', () => {
      lm.recordTransition(1, 'SCOPED', 'test');
      lm.recordTransition(1, 'RESEARCHED', 'test');
      lm.recordTransition(1, 'PLANNED', 'test');
      lm.recordTransition(1, 'AUDITED', 'test');
      lm.recordTransition(1, 'EXECUTING', 'test');
      lm.recordTransition(1, 'VERIFIED', 'test');
      const result = lm.recordTransition(1, 'RETROSPECTED', 'test');
      expect(result.success).toBe(true);
      expect(result.hooks).toHaveLength(1);
      expect(result.hooks[0].name).toBe('lesson-generation');
      expect(result.hooks[0].optional).toBe(false);
    });

    it('SCOPED transition returns no hooks', () => {
      const result = lm.recordTransition(1, 'SCOPED', 'test');
      expect(result.hooks).toHaveLength(0);
    });
  });
});
