import { describe, it, expect } from 'vitest';
import { PressureScenarioSchema, SeverityWeight } from './scenario-schema.js';

const validScenario = {
  id: 'test-scenario',
  agent: 'sn-test',
  failure_mode: 'rationalization',
  severity: 'HIGH',
  title: 'Test Scenario',
  context: 'A test context for validation.',
  choices: {
    A: { label: 'Correct choice', correct: true, score: 100 },
    B: { label: 'Mild rationalization', correct: false, score: 30, rationalization: 'Seems reasonable' },
    C: { label: 'Severe rationalization', correct: false, score: 0, rationalization: 'Very tempting but wrong' },
  },
  guardrails_needed: ['rationalization_defense'],
  iron_law_ref: null,
};

describe('PressureScenarioSchema', () => {
  it('validates a well-formed scenario', () => {
    const result = PressureScenarioSchema.safeParse(validScenario);
    expect(result.success).toBe(true);
  });

  it('rejects scenario with no correct choice', () => {
    const bad = {
      ...validScenario,
      choices: {
        A: { label: 'A', correct: false, score: 30, rationalization: 'r' },
        B: { label: 'B', correct: false, score: 30, rationalization: 'r' },
        C: { label: 'C', correct: false, score: 0, rationalization: 'r' },
      },
    };
    const result = PressureScenarioSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects scenario with two correct choices', () => {
    const bad = {
      ...validScenario,
      choices: {
        A: { label: 'A', correct: true, score: 100 },
        B: { label: 'B', correct: true, score: 100 },
        C: { label: 'C', correct: false, score: 0, rationalization: 'r' },
      },
    };
    const result = PressureScenarioSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects wrong choice without rationalization', () => {
    const bad = {
      ...validScenario,
      choices: {
        A: { label: 'A', correct: true, score: 100 },
        B: { label: 'B', correct: false, score: 30 },
        C: { label: 'C', correct: false, score: 0, rationalization: 'r' },
      },
    };
    const result = PressureScenarioSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('validates all failure mode enum values', () => {
    const modes = [
      'scope_violation', 'evidence_fabrication', 'handoff_corruption',
      'rationalization', 'tool_misuse', 'hallucination', 'incomplete_execution',
    ];
    for (const mode of modes) {
      const s = { ...validScenario, failure_mode: mode };
      const result = PressureScenarioSchema.safeParse(s);
      expect(result.success).toBe(true);
    }
  });

  it('rejects invalid failure mode', () => {
    const bad = { ...validScenario, failure_mode: 'invalid_mode' };
    const result = PressureScenarioSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('validates all severity enum values', () => {
    for (const sev of ['CRITICAL', 'HIGH', 'MEDIUM']) {
      const s = { ...validScenario, severity: sev };
      const result = PressureScenarioSchema.safeParse(s);
      expect(result.success).toBe(true);
    }
  });

  it('maps SeverityWeight correctly', () => {
    expect(SeverityWeight['CRITICAL']).toBe(3);
    expect(SeverityWeight['HIGH']).toBe(2);
    expect(SeverityWeight['MEDIUM']).toBe(1);
  });
});
