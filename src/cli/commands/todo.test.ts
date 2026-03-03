import { describe, expect, it } from 'vitest';
import { buildTaskDefinition, formatAssessmentReport, parsePlanMarkdown } from './todo.js';
import type { AssessmentResult } from '../../core/execution/AssessmentEngine.js';

const SAMPLE_PLAN = `---
phase: 14-todo-assessment-engine
plan: 01
files_modified: [src/core/StateManager.ts, src/core/StateManager.test.ts]
must_haves:
  truths:
    - "StateManager creates the task_assessments table on initialization."
    - "Task assessments include complexity and churn data."
  artifacts:
    - path: "src/core/StateManager.ts"
      contains: "CREATE TABLE IF NOT EXISTS task_assessments"
---

<objective>
Set up the persistence layer for task assessments with technical debt metrics support.
</objective>
`;

function makeAssessmentResult(): AssessmentResult {
  return {
    hash: 'h1',
    score: 0.86,
    investScores: {
      independent: 8,
      negotiable: 7,
      valuable: 9,
      estimable: 8,
      small: 8,
      testable: 9,
      confidence: 0.93,
      divergence_detected: false,
      divergence_reason: null,
      suggestions: ['Keep acceptance criteria measurable.'],
    },
    debtMetrics: {
      complexityScore: 2.3,
      churnCount: 4,
      debtRatio: 0.31,
      testCoverage: 0.5,
    },
    status: 'pass',
    staticCheckFailures: [],
    cached: false,
  };
}

describe('todo command helpers', () => {
  it('parsePlanMarkdown extracts truths, artifacts, files, and objective', () => {
    const parsed = parsePlanMarkdown(SAMPLE_PLAN);
    expect(parsed.truths).toHaveLength(2);
    expect(parsed.truths[0]).toContain('task_assessments table');
    expect(parsed.artifacts).toHaveLength(1);
    expect(parsed.artifacts[0].path).toBe('src/core/StateManager.ts');
    expect(parsed.artifacts[0].contains).toContain('task_assessments');
    expect(parsed.filesModified).toEqual(['src/core/StateManager.ts', 'src/core/StateManager.test.ts']);
    expect(parsed.phaseGoal).toContain('persistence layer');
  });

  it('buildTaskDefinition maps parsed plan fields to assessment input', () => {
    const parsed = parsePlanMarkdown(SAMPLE_PLAN);
    const taskDef = buildTaskDefinition(parsed);
    expect(taskDef.abstract).toContain('StateManager creates');
    expect(taskDef.command).toBe('src/core/StateManager.ts');
    expect(taskDef.expectedOutput).toContain('CREATE TABLE IF NOT EXISTS task_assessments');
    expect(taskDef.files).toEqual(['src/core/StateManager.ts', 'src/core/StateManager.test.ts']);
    expect(taskDef.phaseGoal).toContain('persistence layer');
  });

  it('formatAssessmentReport renders required sections', () => {
    const report = formatAssessmentReport(
      '14',
      '01',
      makeAssessmentResult(),
      'pass',
      new Date('2026-02-27T12:00:00Z')
    );

    expect(report).toContain('# Assessment Report — Phase 14, Plan 01');
    expect(report).toContain('## INVEST Scores');
    expect(report).toContain('## Technical Debt');
    expect(report).toContain('## Static Check Failures');
    expect(report).toContain('## Divergence');
    expect(report).toContain('## Suggestions');
    expect(report).toContain('[PASS]');
  });
});
