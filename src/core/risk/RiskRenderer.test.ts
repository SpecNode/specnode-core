import { describe, it, expect, beforeEach } from 'vitest';
import chalk from 'chalk';
import { RiskRenderer } from './RiskRenderer.js';
import type { RiskAssessment, RiskDimensionScore } from './types.js';

beforeEach(() => {
  chalk.level = 0;
});

function makeAssessment(overrides?: Partial<RiskAssessment>): RiskAssessment {
  const dimensions: RiskDimensionScore[] = [
    { dimension: 'dependency_readiness', score: 1.0, rating: 'LOW', factors: [{ name: 'No dependencies', value: 0, source: 'ROADMAP.md', contribution: 1.0 }], topFactor: 'No dependencies' },
    { dimension: 'scope_complexity', score: 1.5, rating: 'LOW', factors: [{ name: 'Requirement count', value: 1, source: 'REQUIREMENTS.md', contribution: 1.0 }], topFactor: 'Requirement count' },
    { dimension: 'blast_radius', score: 1.0, rating: 'LOW', factors: [{ name: 'Downstream phases', value: 0, source: 'ROADMAP.md', contribution: 1.0 }], topFactor: 'Downstream phases' },
    { dimension: 'coverage_gap', score: 1.0, rating: 'LOW', factors: [{ name: 'Test-to-source ratio', value: 0.9, source: 'Filesystem', contribution: 1.0 }], topFactor: 'Test-to-source ratio' },
    { dimension: 'historical_risk', score: 1.5, rating: 'LOW', factors: [{ name: 'No milestone history', value: 0, source: 'Phase artifacts', contribution: 2.5 }], topFactor: 'No milestone history' },
  ];
  return {
    phaseNumber: 22,
    phaseName: 'Risk Gate',
    phaseSlug: 'risk-gate',
    compositeScore: 1.2,
    compositeRating: 'LOW',
    dimensions,
    highestDimension: 'scope_complexity',
    gateStatus: 'PASS',
    mitigations: [],
    assessedAt: '2026-02-28T12:00:00.000Z',
    ...overrides,
  };
}

describe('RiskRenderer', () => {
  describe('renderTerminal', () => {
    it('includes score header', () => {
      const output = RiskRenderer.renderTerminal(makeAssessment());
      expect(output).toContain('Risk Score: 1.2/5.0');
      expect(output).toContain('LOW');
    });

    it('includes dimension table with 5 dimensions', () => {
      const output = RiskRenderer.renderTerminal(makeAssessment());
      expect(output).toContain('Dependency Readiness');
      expect(output).toContain('Scope Complexity');
      expect(output).toContain('Blast Radius');
      expect(output).toContain('Coverage Gap');
      expect(output).toContain('Historical Risk');
    });

    it('includes gate block when BLOCKED', () => {
      const output = RiskRenderer.renderTerminal(makeAssessment({
        gateStatus: 'BLOCKED',
        compositeScore: 4.2,
        compositeRating: 'HIGH',
      }));
      expect(output).toContain('PLANNING BLOCKED');
      expect(output).toContain('--force --reason');
    });

    it('does not include gate block when PASS', () => {
      const output = RiskRenderer.renderTerminal(makeAssessment());
      expect(output).not.toContain('PLANNING BLOCKED');
    });

    it('includes mitigations when present', () => {
      const output = RiskRenderer.renderTerminal(makeAssessment({
        mitigations: ['Complete dependency Phase 19 before proceeding'],
      }));
      expect(output).toContain('Mitigation Recommendations');
      expect(output).toContain('Complete dependency Phase 19');
    });

    it('includes artifact path', () => {
      const output = RiskRenderer.renderTerminal(makeAssessment());
      expect(output).toContain('.planning/phases/22-risk-gate/RISK-ASSESSMENT.md');
    });
  });

  describe('renderAllTerminal', () => {
    it('sorts by descending risk score', () => {
      const a1 = makeAssessment({ phaseNumber: 22, compositeScore: 2.5 });
      const a2 = makeAssessment({ phaseNumber: 23, compositeScore: 3.8 });
      const a3 = makeAssessment({ phaseNumber: 24, compositeScore: 1.2 });
      const output = RiskRenderer.renderAllTerminal([a1, a2, a3]);
      const idx22 = output.indexOf('22');
      const idx23 = output.indexOf('23');
      const idx24 = output.indexOf('24');
      // 23 (3.8) should appear before 22 (2.5) which should appear before 24 (1.2)
      expect(idx23).toBeLessThan(idx22);
      expect(idx22).toBeLessThan(idx24);
    });

    it('includes all columns', () => {
      const output = RiskRenderer.renderAllTerminal([makeAssessment()]);
      expect(output).toContain('Phase');
      expect(output).toContain('Name');
      expect(output).toContain('Risk');
      expect(output).toContain('Rating');
      expect(output).toContain('Highest Dimension');
      expect(output).toContain('Action');
    });

    it('shows correct action labels', () => {
      const low = makeAssessment({ phaseNumber: 1, compositeScore: 1.5 });
      const mod = makeAssessment({ phaseNumber: 2, compositeScore: 2.5 });
      const elev = makeAssessment({ phaseNumber: 3, compositeScore: 3.5 });
      const blocked = makeAssessment({ phaseNumber: 4, compositeScore: 4.2, gateStatus: 'BLOCKED' });
      const output = RiskRenderer.renderAllTerminal([low, mod, elev, blocked]);
      expect(output).toContain('Proceed');
      expect(output).toContain('Proceed with awareness');
      expect(output).toContain('Research recommended');
      expect(output).toContain('BLOCKED');
    });

    it('handles empty array', () => {
      const output = RiskRenderer.renderAllTerminal([]);
      expect(output).toContain('No unstarted phases found');
    });
  });

  describe('renderJson', () => {
    it('returns valid JSON with version 1', () => {
      const json = RiskRenderer.renderJson(makeAssessment());
      const parsed = JSON.parse(json);
      expect(parsed.version).toBe(1);
    });

    it('includes all assessment fields', () => {
      const json = RiskRenderer.renderJson(makeAssessment());
      const parsed = JSON.parse(json);
      expect(parsed.assessment.phaseNumber).toBe(22);
      expect(parsed.assessment.compositeScore).toBe(1.2);
      expect(parsed.assessment.dimensions).toHaveLength(5);
      expect(parsed.assessment.gateStatus).toBe('PASS');
    });
  });

  describe('renderAllJson', () => {
    it('returns valid JSON with version 1 and assessments array', () => {
      const json = RiskRenderer.renderAllJson([makeAssessment()]);
      const parsed = JSON.parse(json);
      expect(parsed.version).toBe(1);
      expect(Array.isArray(parsed.assessments)).toBe(true);
      expect(parsed.assessments).toHaveLength(1);
    });

    it('sorts by descending compositeScore', () => {
      const a1 = makeAssessment({ phaseNumber: 22, compositeScore: 2.0 });
      const a2 = makeAssessment({ phaseNumber: 23, compositeScore: 3.5 });
      const json = RiskRenderer.renderAllJson([a1, a2]);
      const parsed = JSON.parse(json);
      expect(parsed.assessments[0].compositeScore).toBe(3.5);
      expect(parsed.assessments[1].compositeScore).toBe(2.0);
    });
  });

  describe('renderGateMessage', () => {
    it('returns green one-liner for PASS', () => {
      const msg = RiskRenderer.renderGateMessage(makeAssessment());
      expect(msg).toContain('Risk Gate: PASS');
      expect(msg).toContain('1.2/5.0');
    });

    it('returns red block for BLOCKED with bypass', () => {
      const msg = RiskRenderer.renderGateMessage(makeAssessment({
        gateStatus: 'BLOCKED',
        compositeScore: 4.3,
        compositeRating: 'HIGH',
      }));
      expect(msg).toContain('Risk Gate: BLOCKED');
      expect(msg).toContain('--force --reason');
    });

    it('includes phase number in bypass instructions', () => {
      const msg = RiskRenderer.renderGateMessage(makeAssessment({
        phaseNumber: 25,
        gateStatus: 'BLOCKED',
        compositeScore: 4.5,
        compositeRating: 'HIGH',
      }));
      expect(msg).toContain('sn phase plan 25');
    });
  });

  describe('generateArtifact', () => {
    it('generates valid Markdown with all sections', () => {
      const md = RiskRenderer.generateArtifact(makeAssessment());
      expect(md).toContain('# Risk Assessment:');
      expect(md).toContain('## Recommended Action');
      expect(md).toContain('## Dimension Breakdown');
      expect(md).toContain('## Dimension Details');
      expect(md).toContain('## Mitigation Recommendations');
      expect(md).toContain('## Metadata');
    });

    it('includes 5 dimension rows in breakdown table', () => {
      const md = RiskRenderer.generateArtifact(makeAssessment());
      expect(md).toContain('Dependency Readiness');
      expect(md).toContain('Scope Complexity');
      expect(md).toContain('Blast Radius');
      expect(md).toContain('Coverage Gap');
      expect(md).toContain('Historical Risk');
    });

    it('includes dimension details for all 5 dimensions', () => {
      const md = RiskRenderer.generateArtifact(makeAssessment());
      const detailHeadings = md.match(/^### .+/gm) || [];
      expect(detailHeadings.length).toBe(5);
    });

    it('includes mitigations when present', () => {
      const md = RiskRenderer.generateArtifact(makeAssessment({
        mitigations: ['Address unmet dependencies', 'Add test coverage'],
      }));
      expect(md).toContain('- Address unmet dependencies');
      expect(md).toContain('- Add test coverage');
    });

    it('shows "None" when mitigations are empty', () => {
      const md = RiskRenderer.generateArtifact(makeAssessment({ mitigations: [] }));
      expect(md).toContain('None');
    });

    it('includes metadata with gate threshold', () => {
      const md = RiskRenderer.generateArtifact(makeAssessment());
      expect(md).toContain('Gate Threshold: 4');
      expect(md).toContain('Scale: 1.0 (lowest risk) to 5.0 (highest risk)');
    });

    it('shows recommended action based on score', () => {
      const low = RiskRenderer.generateArtifact(makeAssessment({ compositeScore: 1.5 }));
      expect(low).toContain('Proceed with planning');

      const mod = RiskRenderer.generateArtifact(makeAssessment({ compositeScore: 2.5 }));
      expect(mod).toContain('Proceed with awareness');

      const elev = RiskRenderer.generateArtifact(makeAssessment({ compositeScore: 3.5 }));
      expect(elev).toContain('Research recommended');

      const blocked = RiskRenderer.generateArtifact(makeAssessment({ compositeScore: 4.5, gateStatus: 'BLOCKED' }));
      expect(blocked).toContain('PLANNING BLOCKED');
    });
  });
});
