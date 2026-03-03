// src/core/risk/RiskRenderer.ts — Phase 22 Risk Gate presentation layer

import chalk from 'chalk';
import Table from 'cli-table3';
import type {
  RiskAssessment,
  RiskDimensionScore,
  RiskRating,
  RiskJsonOutput,
  RiskAllJsonOutput,
} from './types.js';
import { DIMENSION_NAMES, RISK_BLOCK_THRESHOLD } from './types.js';

export class RiskRenderer {
  /** Render single-phase risk assessment to terminal. */
  static renderTerminal(assessment: RiskAssessment): string {
    const lines: string[] = [];

    lines.push('');
    lines.push(RiskRenderer._renderScoreHeader(assessment));
    lines.push('');
    lines.push(RiskRenderer._renderDimensionTable(assessment.dimensions));

    if (assessment.gateStatus === 'BLOCKED') {
      lines.push('');
      lines.push(
        chalk.red.bold(
          `PLANNING BLOCKED — Risk score ${assessment.compositeScore}/5.0 exceeds threshold (${RISK_BLOCK_THRESHOLD}).`,
        ),
      );
      lines.push(
        chalk.red(
          `To proceed: sn phase plan ${assessment.phaseNumber} --force --reason "your justification"`,
        ),
      );
    }

    if (assessment.mitigations.length > 0) {
      lines.push('');
      lines.push(chalk.bold('Mitigation Recommendations:'));
      assessment.mitigations.forEach((m, i) => {
        lines.push(`  ${i + 1}. ${m}`);
      });
    }

    lines.push('');
    lines.push(
      chalk.dim(
        `Full assessment: .planning/phases/${assessment.phaseNumber}-${assessment.phaseSlug}/RISK-ASSESSMENT.md`,
      ),
    );

    return lines.join('\n');
  }

  /** Render ranked table of all unstarted phases. */
  static renderAllTerminal(assessments: RiskAssessment[]): string {
    const sorted = [...assessments].sort(
      (a, b) => b.compositeScore - a.compositeScore,
    );

    const lines: string[] = [];
    lines.push('');
    lines.push(chalk.bold('Risk Rankings — All Unstarted Phases'));
    lines.push('');

    if (sorted.length === 0) {
      lines.push(chalk.dim('  No unstarted phases found.'));
      return lines.join('\n');
    }

    const table = new Table({
      head: ['Phase', 'Name', 'Risk', 'Rating', 'Highest Dimension', 'Action'].map(
        h => chalk.bold(h),
      ),
      style: { head: [], border: [] },
    });

    for (const a of sorted) {
      const colorFn = RiskRenderer._colorForRating(a.compositeRating);
      let action: string;
      if (a.compositeScore < 2.0) action = 'Proceed';
      else if (a.compositeScore < 3.0) action = 'Proceed with awareness';
      else if (a.compositeScore < 4.0) action = 'Research recommended';
      else action = 'BLOCKED';

      table.push([
        String(a.phaseNumber),
        a.phaseName,
        colorFn(`${a.compositeScore}/5.0`),
        colorFn(a.compositeRating),
        DIMENSION_NAMES[a.highestDimension],
        a.compositeScore >= 4.0 ? chalk.red(action) : action,
      ]);
    }

    lines.push(table.toString());
    lines.push('');
    lines.push(chalk.dim(`${sorted.length} phases ranked.`));

    return lines.join('\n');
  }

  /** JSON output for single phase. */
  static renderJson(assessment: RiskAssessment): string {
    // [H:C1-1] Use `as` type assertion instead of `satisfies`
    return JSON.stringify({ version: 1, assessment } as RiskJsonOutput, null, 2);
  }

  /** JSON output for all phases. */
  static renderAllJson(assessments: RiskAssessment[]): string {
    const sorted = [...assessments].sort(
      (a, b) => b.compositeScore - a.compositeScore,
    );
    // [H:C1-1] Use `as` type assertion instead of `satisfies`
    return JSON.stringify(
      { version: 1, assessments: sorted } as RiskAllJsonOutput,
      null,
      2,
    );
  }

  /** Short gate message for plan.ts integration. */
  static renderGateMessage(assessment: RiskAssessment): string {
    if (assessment.gateStatus === 'PASS') {
      return chalk.green(
        `Risk Gate: PASS (${assessment.compositeScore}/5.0 — ${assessment.compositeRating})`,
      );
    }

    const lines: string[] = [];
    lines.push(
      chalk.red.bold(
        `Risk Gate: BLOCKED (${assessment.compositeScore}/5.0 — ${assessment.compositeRating})`,
      ),
    );
    lines.push(
      chalk.red(
        `  Highest risk: ${DIMENSION_NAMES[assessment.highestDimension]}`,
      ),
    );
    lines.push(
      chalk.red(
        `  Bypass: sn phase plan ${assessment.phaseNumber} --force --reason "your justification"`,
      ),
    );
    lines.push(
      chalk.dim(
        `  Full assessment: .planning/phases/${assessment.phaseNumber}-${assessment.phaseSlug}/RISK-ASSESSMENT.md`,
      ),
    );
    return lines.join('\n');
  }

  /** Generate RISK-ASSESSMENT.md artifact content. */
  static generateArtifact(assessment: RiskAssessment): string {
    const lines: string[] = [];

    lines.push(`# Risk Assessment: Phase ${assessment.phaseNumber} — ${assessment.phaseName}`);
    lines.push('');
    lines.push(`> Assessed: ${assessment.assessedAt}`);
    lines.push(`> Composite Score: ${assessment.compositeScore}/5.0 (${assessment.compositeRating})`);
    lines.push(`> Gate Status: ${assessment.gateStatus}`);
    lines.push('');

    // Recommended action
    lines.push('## Recommended Action');
    lines.push('');
    if (assessment.compositeScore < 2.0) {
      lines.push('Proceed with planning. Risk is low across all dimensions.');
    } else if (assessment.compositeScore < 3.0) {
      lines.push('Proceed with awareness. Some dimensions show moderate risk.');
    } else if (assessment.compositeScore < 4.0) {
      lines.push('Research recommended before planning. Multiple dimensions show elevated risk.');
    } else {
      lines.push('**PLANNING BLOCKED.** Risk score exceeds threshold. Address mitigations before proceeding.');
      lines.push(`To bypass: \`sn phase plan ${assessment.phaseNumber} --force --reason "your justification"\``);
    }
    lines.push('');

    // Dimension breakdown table
    lines.push('## Dimension Breakdown');
    lines.push('');
    lines.push('| Dimension | Score | Rating | Top Factor |');
    lines.push('|-----------|-------|--------|------------|');
    for (const d of assessment.dimensions) {
      lines.push(
        `| ${DIMENSION_NAMES[d.dimension]} | ${d.score.toFixed(1)}/5.0 | ${d.rating} | ${d.topFactor} |`,
      );
    }
    lines.push('');

    // Dimension details
    lines.push('## Dimension Details');
    lines.push('');
    for (const d of assessment.dimensions) {
      lines.push(`### ${DIMENSION_NAMES[d.dimension]} — ${d.score.toFixed(1)}/5.0 (${d.rating})`);
      lines.push('');
      if (d.factors.length > 0) {
        lines.push('| Factor | Value | Source | Contribution |');
        lines.push('|--------|-------|--------|-------------|');
        for (const f of d.factors) {
          lines.push(`| ${f.name} | ${f.value} | ${f.source} | ${f.contribution.toFixed(2)} |`);
        }
      } else {
        lines.push('No factors recorded.');
      }
      lines.push('');
    }

    // Mitigations
    lines.push('## Mitigation Recommendations');
    lines.push('');
    if (assessment.mitigations.length === 0) {
      lines.push('None — all dimensions within acceptable risk levels.');
    } else {
      for (const m of assessment.mitigations) {
        lines.push(`- ${m}`);
      }
    }
    lines.push('');

    // Metadata
    lines.push('## Metadata');
    lines.push('');
    lines.push(`- Phase: ${assessment.phaseNumber} (${assessment.phaseSlug})`);
    lines.push(`- Gate Threshold: ${RISK_BLOCK_THRESHOLD}`);
    lines.push('- Scale: 1.0 (lowest risk) to 5.0 (highest risk)');
    lines.push(`- Assessed At: ${assessment.assessedAt}`);
    lines.push('');

    return lines.join('\n');
  }

  /** Score header with color. */
  static _renderScoreHeader(assessment: RiskAssessment): string {
    const colorFn = RiskRenderer._colorForRating(assessment.compositeRating);
    return colorFn(
      `Risk Score: ${assessment.compositeScore}/5.0 — ${assessment.compositeRating}`,
    );
  }

  /** Dimension table. */
  static _renderDimensionTable(dimensions: RiskDimensionScore[]): string {
    const table = new Table({
      head: ['Dimension', 'Score', 'Rating', 'Top Factor'].map(h =>
        chalk.bold(h),
      ),
      style: { head: [], border: [] },
    });

    for (const d of dimensions) {
      const colorFn = RiskRenderer._colorForRating(d.rating);
      table.push([
        DIMENSION_NAMES[d.dimension],
        colorFn(`${d.score.toFixed(1)}`),
        colorFn(d.rating),
        d.topFactor,
      ]);
    }

    return table.toString();
  }

  /** Return chalk color function for a rating. */
  static _colorForRating(rating: RiskRating): (s: string) => string {
    switch (rating) {
      case 'HIGH':
      case 'CRITICAL':
        return chalk.red;
      case 'ELEVATED':
        return chalk.yellow;
      case 'LOW':
      case 'MODERATE':
      default:
        return chalk.green;
    }
  }
}
