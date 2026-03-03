import Table from 'cli-table3';
import chalk from 'chalk';
import fs from 'node:fs';
import type {
  WishlistAnalysis,
  GapEntry,
  CoverageSummary,
  WishlistOptions,
  OutputFormat,
} from './types.js';

/**
 * Formats WishlistAnalysis results for terminal, Markdown, and JSON output.
 */
export class WishlistReporter {
  /**
   * Main entry point: format and optionally write report.
   */
  report(analysis: WishlistAnalysis, options: WishlistOptions): string {
    let format: OutputFormat;
    if (options.json) {
      format = 'json';
    } else if (options.output) {
      format = 'markdown';
    } else {
      format = 'terminal';
    }

    let output: string;
    switch (format) {
      case 'json':
        output = this.formatJson(analysis, options);
        break;
      case 'markdown':
        output = this.formatMarkdown(analysis, options);
        break;
      default:
        output = this.formatTerminal(analysis, options);
    }

    if (options.output) {
      try {
        fs.writeFileSync(options.output, output, 'utf-8');
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        console.error(chalk.red(`Failed to write report: ${msg}`));
        process.exitCode = 1;
      }
    }

    return output;
  }

  /**
   * Format analysis for terminal output with colors and tables.
   */
  formatTerminal(analysis: WishlistAnalysis, options: WishlistOptions): string {
    const sections: string[] = [];

    // Section 1: Coverage Summary
    sections.push(this.renderTerminalCoverage(analysis.summary));

    // Section 2: Gap Table
    const filteredGaps = this.filterGaps(analysis.gaps, options);
    const sortedGaps = this.sortGaps(filteredGaps, options);
    if (sortedGaps.length > 0 || options.all) {
      sections.push(this.renderTerminalGapTable(sortedGaps, options));
    }

    // Section 3: Recommendations
    if (analysis.recommendations.length > 0) {
      const recLines = [`Top ${analysis.recommendations.length} Recommendations:`];
      analysis.recommendations.forEach((rec, i) => {
        recLines.push(`  ${i + 1}. #${rec.feature.number} ${rec.feature.name} (priority: ${rec.priorityScore.toFixed(2)}) \u2014 ${rec.feature.tier}, effort: ${rec.effortScore}, value: ${rec.valueScore}`);
      });
      sections.push(recLines.join('\n'));
    } else if (analysis.gaps.length === 0) {
      sections.push('All features shipped! No recommendations.');
    }

    // Section 4: Warnings
    if (analysis.warnings.length > 0) {
      const warnLines = analysis.warnings.map(w => chalk.yellow(`\u26A0 ${w}`));
      sections.push(warnLines.join('\n'));
    }

    return sections.filter(s => s.length > 0).join('\n\n');
  }

  /**
   * Format analysis as Markdown.
   */
  formatMarkdown(analysis: WishlistAnalysis, options: WishlistOptions): string {
    const lines: string[] = [];

    lines.push(`# Wishlist Report`);
    lines.push(`> Generated: ${analysis.generatedAt}`);
    lines.push('');

    // Coverage Summary
    lines.push('## Coverage Summary');
    lines.push('');
    const s = analysis.summary;
    lines.push(`- **Coverage:** ${s.coveragePercent.toFixed(1)}% (${s.shippedFeatures}/${s.totalFeatures} features shipped)`);
    lines.push(`- **Public:** ${s.byTier.public.shipped}/${s.byTier.public.total} | **Pro:** ${s.byTier.pro.shipped}/${s.byTier.pro.total} | **Private:** ${s.byTier.private.shipped}/${s.byTier.private.total}`);
    lines.push('');

    // Gap Analysis
    const filteredGaps = this.filterGaps(analysis.gaps, options);
    const sortedGaps = this.sortGaps(filteredGaps, options);
    if (sortedGaps.length > 0) {
      lines.push('## Gap Analysis');
      lines.push('');
      const headers = ['#', 'Feature', 'Tier', 'Effort', 'Value', 'Priority'];
      if (options.verbose) headers.push('Files', 'Feasibility');
      lines.push(`| ${headers.join(' | ')} |`);
      lines.push(`| ${headers.map(() => '---').join(' | ')} |`);
      for (const gap of sortedGaps) {
        const row = [
          String(gap.feature.number),
          gap.feature.name,
          gap.feature.tier,
          String(gap.effortScore),
          String(gap.valueScore),
          gap.priorityScore.toFixed(2),
        ];
        if (options.verbose) {
          row.push(String(gap.affectedFiles.length));
          row.push(gap.feasibilityScore !== null ? String(gap.feasibilityScore) : 'N/A');
        }
        lines.push(`| ${row.join(' | ')} |`);
      }
      lines.push('');
    }

    // Recommendations
    if (analysis.recommendations.length > 0) {
      lines.push('## Recommendations');
      lines.push('');
      analysis.recommendations.forEach((rec, i) => {
        lines.push(`${i + 1}. **#${rec.feature.number} ${rec.feature.name}** (priority: ${rec.priorityScore.toFixed(2)}) \u2014 ${rec.feature.tier}, effort: ${rec.effortScore}, value: ${rec.valueScore}`);
      });
      lines.push('');
    }

    // Warnings
    if (analysis.warnings.length > 0) {
      lines.push('## Warnings');
      lines.push('');
      for (const w of analysis.warnings) {
        lines.push(`- ${w}`);
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Format analysis as JSON.
   */
  formatJson(analysis: WishlistAnalysis, options: WishlistOptions): string {
    const filteredGaps = this.filterGaps(analysis.gaps, options);
    const sortedGaps = this.sortGaps(filteredGaps, options);

    return JSON.stringify({
      summary: analysis.summary,
      gaps: sortedGaps,
      recommendations: analysis.recommendations,
      warnings: analysis.warnings,
      generatedAt: analysis.generatedAt,
    }, null, 2);
  }

  /**
   * Render a coverage progress bar.
   */
  renderCoverageBar(percent: number, width: number = 30): string {
    const filled = Math.round(percent / 100 * width);
    const unfilled = width - filled;
    return `[${chalk.green('#'.repeat(filled))}${chalk.dim('-'.repeat(unfilled))}] ${percent.toFixed(1)}%`;
  }

  // ---- Private helpers ----

  private renderTerminalCoverage(summary: CoverageSummary): string {
    const bar = this.renderCoverageBar(summary.coveragePercent);
    const tierLine = `  Public: ${summary.byTier.public.shipped}/${summary.byTier.public.total} | Pro: ${summary.byTier.pro.shipped}/${summary.byTier.pro.total} | Private: ${summary.byTier.private.shipped}/${summary.byTier.private.total}`;
    return `${bar} (${summary.shippedFeatures}/${summary.totalFeatures} features shipped)\n${tierLine}`;
  }

  private renderTerminalGapTable(gaps: GapEntry[], options: WishlistOptions): string {
    const head = ['#', 'Feature', 'Tier', 'Effort', 'Value', 'Priority'];
    if (options.verbose) head.push('Files', 'Feasibility');

    const table = new Table({ head });

    for (const gap of gaps) {
      const row: string[] = [
        String(gap.feature.number),
        gap.feature.name,
        gap.feature.tier,
        colorEffort(gap.effortScore),
        colorValue(gap.valueScore),
        gap.priorityScore.toFixed(2),
      ];
      if (options.verbose) {
        row.push(String(gap.affectedFiles.length));
        row.push(gap.feasibilityScore !== null ? String(gap.feasibilityScore) : 'N/A');
      }
      table.push(row);
    }

    return table.toString();
  }

  private filterGaps(gaps: GapEntry[], options: WishlistOptions): GapEntry[] {
    let filtered = [...gaps];
    if (options.tier) {
      filtered = filtered.filter(g => g.feature.tier === options.tier);
    }
    return filtered;
  }

  private sortGaps(gaps: GapEntry[], options: WishlistOptions): GapEntry[] {
    const sorted = [...gaps];
    switch (options.sort) {
      case 'effort':
        sorted.sort((a, b) => a.effortScore - b.effortScore);
        break;
      case 'value':
        sorted.sort((a, b) => b.valueScore - a.valueScore);
        break;
      case 'tier': {
        const tierOrder = { public: 0, pro: 1, private: 2 };
        sorted.sort((a, b) => tierOrder[a.feature.tier] - tierOrder[b.feature.tier]);
        break;
      }
      default:
        sorted.sort((a, b) => b.priorityScore - a.priorityScore);
    }
    return sorted;
  }
}

function colorEffort(score: number): string {
  if (score >= 8) return chalk.red(String(score));
  if (score >= 5) return chalk.yellow(String(score));
  return chalk.green(String(score));
}

function colorValue(score: number): string {
  if (score >= 7) return chalk.green(String(score));
  if (score >= 4) return chalk.yellow(String(score));
  return chalk.dim(String(score));
}
