/**
 * ReportRenderer — Presentation layer for Progress Reporter.
 *
 * Renders structured ReportContent to:
 * - Terminal: chalk for color, cli-table3 for tables
 * - Markdown: self-contained .md file
 * - JSON: versioned ReportJsonOutput schema (from raw ReportData, not ReportContent)
 *
 * All methods are static, return string. Follows PulseRenderer pattern.
 */

import chalk from 'chalk';
import Table from 'cli-table3';
import type {
  ReportContent,
  ReportData,
  ReportSection,
  ReportSectionContent,
  ReportJsonOutput,
  MilestoneProgress,
  PhaseStatus,
  TodoSummary,
  AttentionItem,
  MilestoneComparison,
  HealthSnapshot,
  HealthSnapshotRow,
} from './types.js';

export class ReportRenderer {
  /**
   * Render ReportContent to terminal with colors and tables.
   */
  static renderTerminal(content: ReportContent): string {
    const lines: string[] = [];

    // Header
    lines.push('');
    lines.push(chalk.bold(content.title));
    lines.push(chalk.dim(content.subtitle));
    lines.push(chalk.dim('\u2500'.repeat(60)));
    lines.push('');

    // Sections
    for (const section of content.sections) {
      lines.push(chalk.bold.underline(section.title));
      lines.push('');
      lines.push(ReportRenderer._renderSectionTerminal(section.content));
      lines.push('');
    }

    // Footer
    lines.push(chalk.dim('---'));
    lines.push(chalk.dim('Generated: ' + content.generatedAt));

    return lines.join('\n');
  }

  /**
   * Render ReportContent to Markdown.
   */
  static renderMarkdown(content: ReportContent): string {
    const lines: string[] = [];

    lines.push(`# ${content.title}`);
    lines.push(`> ${content.subtitle}`);
    lines.push(`> Generated: ${content.generatedAt}`);
    lines.push('');

    for (const section of content.sections) {
      lines.push(`## ${section.title}`);
      lines.push('');
      lines.push(ReportRenderer._renderSectionMarkdown(section.content));
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Render ReportData to JSON (bypasses audience filtering).
   */
  static renderJson(data: ReportData): string {
    const output: ReportJsonOutput = {
      version: 1,
      generatedAt: data.collectedAt,
      milestone: data.activeMilestone,
      phase: data.activePhase,
      milestoneProgress: data.milestoneProgress,
      phases: data.phaseStatuses,
      health: data.healthSnapshot
        ? { compositeScore: data.healthSnapshot.compositeScore, ratingBand: data.healthSnapshot.ratingBand }
        : null,
      todos: data.todoSummary,
      attentionItems: data.attentionItems,
      comparison: data.milestoneComparison,
      warnings: data.warnings,
    };
    return JSON.stringify(output, null, 2);
  }

  // --- Private terminal rendering ---

  private static _renderSectionTerminal(content: ReportSectionContent): string {
    switch (content.type) {
      case 'milestone-progress':
        return ReportRenderer._renderMilestoneTerminal(content.data);
      case 'phase-table':
        return ReportRenderer._renderPhaseTableTerminal(content.data);
      case 'health-summary':
        return ReportRenderer._renderHealthTerminal(content.data.snapshot, content.data.history);
      case 'attention-list':
        return ReportRenderer._renderAttentionTerminal(content.data);
      case 'todo-summary':
        return ReportRenderer._renderTodoTerminal(content.data);
      case 'comparison':
        return ReportRenderer._renderComparisonTerminal(content.data);
      case 'text':
        return content.data;
    }
  }

  private static _renderMilestoneTerminal(data: MilestoneProgress): string {
    const pct = data.completionPercentage;
    const colorFn = pct >= 75 ? chalk.green : pct >= 50 ? chalk.yellow : chalk.red;
    return `${data.name}: ${data.completedPhases}/${data.totalPhases} phases (${colorFn(`${pct}%`)})\nPlans: ${data.completedPlans}/${data.totalPlans}`;
  }

  private static _renderPhaseTableTerminal(data: PhaseStatus[]): string {
    const table = new Table({
      head: [chalk.bold('#'), chalk.bold('Phase'), chalk.bold('Status'), chalk.bold('Plans'), chalk.bold('Completed')],
      colWidths: [6, 28, 16, 10, 24],
      style: { head: [], border: [] },
    });

    const sorted = [...data].sort((a, b) => a.number - b.number);
    const display = sorted.slice(0, 20);

    for (const phase of display) {
      const statusColor = phase.completed ? chalk.green : phase.status.toLowerCase().includes('progress') ? chalk.yellow : chalk.dim;
      table.push([
        String(phase.number),
        phase.name,
        statusColor(phase.status),
        phase.planCount,
        phase.completedAt ? new Date(phase.completedAt).toLocaleDateString() : chalk.dim('\u2014'),
      ]);
    }

    let result = table.toString();
    if (data.length > 20) {
      result += `\n${chalk.dim(`... and ${data.length - 20} more`)}`;
    }
    return result;
  }

  private static _renderHealthTerminal(snapshot: HealthSnapshot | null, history: HealthSnapshotRow[]): string {
    if (!snapshot) {
      return chalk.dim('Health data not yet available.');
    }

    const bandColor = snapshot.ratingBand === 'Excellent' || snapshot.ratingBand === 'Healthy'
      ? chalk.green
      : snapshot.ratingBand === 'Attention' ? chalk.yellow : chalk.red;

    let result = `Health: ${bandColor.bold(String(snapshot.compositeScore))}/100  [${bandColor(snapshot.ratingBand)}]`;

    if (history.length > 1) {
      const scores = history.map(h => h.composite_score);
      const sparkline = ReportRenderer._renderSparkline(scores);
      result += `\nTrend: ${sparkline}`;
    }

    return result;
  }

  private static _renderAttentionTerminal(data: AttentionItem[]): string {
    return data.map(item => {
      const prefix = item.severity === 'critical' ? chalk.red('CRITICAL')
        : item.severity === 'warning' ? chalk.yellow('WARNING')
        : chalk.dim('INFO');
      return `[${prefix}] ${item.message}\n  -> ${item.suggestedAction}`;
    }).join('\n');
  }

  private static _renderTodoTerminal(data: TodoSummary): string {
    const pct = Math.round(data.throughputRatio * 100);
    return `Todos: ${data.done}/${data.total} complete (${pct}%)\nPending: ${data.pending}`;
  }

  private static _renderComparisonTerminal(data: MilestoneComparison): string {
    const table = new Table({
      head: [chalk.bold('Metric'), chalk.bold(data.left.version), chalk.bold(data.right.version), chalk.bold('Delta')],
      colWidths: [22, 12, 12, 12],
      style: { head: [], border: [] },
    });

    for (const [key, entry] of Object.entries(data.deltas)) {
      const leftStr = entry.left !== null ? String(entry.left) : chalk.dim('\u2014');
      const rightStr = entry.right !== null ? String(entry.right) : chalk.dim('\u2014');
      let deltaStr: string;
      if (entry.delta === null) {
        deltaStr = chalk.dim('\u2014');
      } else if (entry.improved) {
        deltaStr = chalk.green(`+${entry.delta}`);
      } else if (entry.delta === 0) {
        deltaStr = chalk.dim('0');
      } else {
        deltaStr = chalk.red(String(entry.delta));
      }
      table.push([key, leftStr, rightStr, deltaStr]);
    }

    return table.toString();
  }

  // --- Private Markdown rendering ---

  private static _renderSectionMarkdown(content: ReportSectionContent): string {
    switch (content.type) {
      case 'milestone-progress':
        return `**${content.data.name}**: ${content.data.completedPhases}/${content.data.totalPhases} phases (${content.data.completionPercentage}%)\n\nPlans: ${content.data.completedPlans}/${content.data.totalPlans}`;
      case 'phase-table':
        return ReportRenderer._renderPhaseTableMarkdown(content.data);
      case 'health-summary':
        if (!content.data.snapshot) return '_Health data not yet available._';
        return `**Health Score:** ${content.data.snapshot.compositeScore}/100 (${content.data.snapshot.ratingBand})`;
      case 'attention-list':
        return content.data.map(item => `- **${item.severity.toUpperCase()}**: ${item.message} -> ${item.suggestedAction}`).join('\n');
      case 'todo-summary':
        return `**Todos:** ${content.data.done}/${content.data.total} complete (${Math.round(content.data.throughputRatio * 100)}%)\n\nPending: ${content.data.pending}`;
      case 'comparison':
        return ReportRenderer._renderComparisonMarkdown(content.data);
      case 'text':
        return content.data;
    }
  }

  private static _renderPhaseTableMarkdown(data: PhaseStatus[]): string {
    const lines: string[] = [];
    lines.push('| # | Phase | Status | Plans | Completed |');
    lines.push('|---|-------|--------|-------|-----------|');
    for (const phase of data) {
      const completed = phase.completedAt ? new Date(phase.completedAt).toLocaleDateString() : '\u2014';
      lines.push(`| ${phase.number} | ${phase.name} | ${phase.status} | ${phase.planCount} | ${completed} |`);
    }
    return lines.join('\n');
  }

  private static _renderComparisonMarkdown(data: MilestoneComparison): string {
    const lines: string[] = [];
    lines.push(`| Metric | ${data.left.version} | ${data.right.version} | Delta |`);
    lines.push('|--------|------|------|-------|');
    for (const [key, entry] of Object.entries(data.deltas)) {
      const left = entry.left !== null ? String(entry.left) : '\u2014';
      const right = entry.right !== null ? String(entry.right) : '\u2014';
      const delta = entry.delta !== null ? String(entry.delta) : '\u2014';
      lines.push(`| ${key} | ${left} | ${right} | ${delta} |`);
    }
    return lines.join('\n');
  }

  /**
   * Render a sparkline from numeric values using Unicode block characters.
   * Blocks: U+2581 through U+2588 (8 levels).
   */
  private static _renderSparkline(scores: number[], max: number = 100): string {
    if (scores.length === 0) return '';
    const blocks = ['\u2581', '\u2582', '\u2583', '\u2584', '\u2585', '\u2586', '\u2587', '\u2588'];
    return scores.map(score => {
      const idx = Math.min(7, Math.floor((score / max) * 8));
      return blocks[idx];
    }).join('');
  }
}
