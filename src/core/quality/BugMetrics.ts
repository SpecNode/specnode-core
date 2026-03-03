// src/core/quality/BugMetrics.ts — Phase 34 Bug Hunter metrics and rendering

import chalk from 'chalk';
import Table from 'cli-table3';
import type { StateManager } from '../StateManager.js';
import type { Bug, BugStats, BugSeverity, BugCategory, BugTimelineEvent } from './types.js';
import { BUG_SEVERITY_ORDER } from './types.js';

export class BugMetrics {
  constructor(private stateManager: StateManager) {}

  getStats(milestone?: string): BugStats {
    return this.stateManager.getBugStats(milestone);
  }

  renderOverview(stats: BugStats): string {
    const lines: string[] = [];

    lines.push('');
    lines.push(chalk.bold('Bug Hunter — Quality Intelligence'));
    lines.push('');
    lines.push(
      `Open: ${chalk.red(String(stats.open))}  Resolved: ${chalk.green(String(stats.resolved))}  Won't Fix: ${chalk.dim(String(stats.wont_fix))}  Total: ${stats.total}`,
    );
    lines.push('');

    // Severity distribution table
    if (stats.total > 0) {
      const sevTable = new Table({
        head: ['Severity', 'Count', '%'],
        colWidths: [12, 8, 8],
      });

      const severityColors: Record<BugSeverity, (s: string) => string> = {
        critical: chalk.red,
        major: chalk.yellow,
        minor: chalk.cyan,
        cosmetic: chalk.dim,
      };

      for (const sev of BUG_SEVERITY_ORDER) {
        const count = stats.by_severity[sev];
        const pct = stats.total > 0 ? ((count / stats.total) * 100).toFixed(1) : '0.0';
        sevTable.push([severityColors[sev](sev), String(count), `${pct}%`]);
      }

      lines.push(chalk.bold('Severity Distribution:'));
      lines.push(sevTable.toString());
      lines.push('');

      // Category breakdown (only non-zero)
      const catTable = new Table({
        head: ['Category', 'Count', '%'],
        colWidths: [18, 8, 8],
      });

      let hasCategoryData = false;
      for (const [cat, count] of Object.entries(stats.by_category)) {
        if (count > 0) {
          const pct = ((count / stats.total) * 100).toFixed(1);
          catTable.push([cat, String(count), `${pct}%`]);
          hasCategoryData = true;
        }
      }

      if (hasCategoryData) {
        lines.push(chalk.bold('Category Breakdown:'));
        lines.push(catTable.toString());
      }
    }

    return lines.join('\n');
  }

  renderTrends(stats: BugStats): string {
    const milestones = Object.keys(stats.by_milestone);
    if (milestones.length < 2) {
      return chalk.dim('Not enough data for trends (need 2+ milestones)');
    }

    const lines: string[] = [];
    lines.push('');
    lines.push(chalk.bold('Bug Trends:'));

    const table = new Table({
      head: ['Milestone', 'Open', 'Resolved', "Won't Fix", 'Trend'],
      colWidths: [14, 8, 10, 12, 14],
    });

    let prevOpen: number | null = null;
    for (const ms of milestones) {
      const data = stats.by_milestone[ms];
      let trend = chalk.dim('--');

      if (prevOpen !== null) {
        if (data.open < prevOpen) {
          trend = chalk.green('v improving');
        } else if (data.open > prevOpen) {
          trend = chalk.red('^ degrading');
        } else {
          trend = chalk.dim('= stable');
        }
      }

      table.push([ms, String(data.open), String(data.resolved), String(data.wont_fix), trend]);
      prevOpen = data.open;
    }

    lines.push(table.toString());
    return lines.join('\n');
  }

  renderJson(stats: BugStats): string {
    return JSON.stringify(stats, null, 2);
  }

  renderSearchResults(bugs: Bug[], query: string): string {
    if (bugs.length === 0) {
      return chalk.dim(`No bugs matching "${query}". Run 'sn bug-hunt' to scan for bugs or 'sn bug add' to create one.`);
    }

    const table = new Table({
      head: ['ID', 'Severity', 'Category', 'Phase', 'Title'],
      colWidths: [10, 10, 16, 8, 42],
    });

    for (const bug of bugs) {
      const title = bug.title.length > 40 ? bug.title.slice(0, 37) + '...' : bug.title;
      const highlighted = title.replace(new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => chalk.yellow(m));
      table.push([bug.id, bug.severity, bug.category, String(bug.source_phase || '-'), highlighted]);
    }

    return table.toString();
  }

  renderBugDetail(
    bug: Bug,
    timeline: Array<{ event: string; actor: string; created_at: number }>,
  ): string {
    const lines: string[] = [];

    lines.push('');
    lines.push(chalk.bold(`${bug.id}: ${bug.title}`));
    lines.push('');

    // Status badge
    const statusColors: Record<string, (s: string) => string> = {
      open: chalk.red,
      investigating: chalk.yellow,
      resolved: chalk.green,
      'wont-fix': chalk.dim,
    };
    const statusColor = statusColors[bug.status] || chalk.white;
    lines.push(`Status: ${statusColor(bug.status)}`);
    lines.push(`Severity: ${bug.severity}  Priority: ${bug.priority}  Category: ${bug.category}`);
    lines.push(`Milestone: ${bug.milestone}  Source Phase: ${bug.source_phase || '-'}  Criterion: ${bug.source_criterion || '-'}`);
    lines.push('');

    // Description
    const desc = bug.description ? bug.description.slice(0, 500) : '(no description)';
    lines.push(chalk.bold('Description:'));
    lines.push(desc);
    lines.push('');

    // Root cause
    if (bug.root_cause) {
      lines.push(chalk.bold('Root Cause:'));
      lines.push(bug.root_cause);
      lines.push('');
    }

    // Timeline
    if (timeline.length > 0) {
      lines.push(chalk.bold('Timeline:'));
      for (const event of timeline) {
        const ts = new Date(event.created_at).toISOString().split('T')[0];
        lines.push(`  ${ts} | ${event.event} | ${event.actor}`);
      }
    }

    return lines.join('\n');
  }

  renderBugList(bugs: Bug[]): string {
    if (bugs.length === 0) {
      return chalk.dim("No bugs found. Run 'sn bug-hunt' to scan for bugs or 'sn bug add' to create one.");
    }

    const table = new Table({
      head: ['ID', 'Severity', 'Priority', 'Category', 'Phase', 'Title'],
      colWidths: [10, 10, 10, 16, 8, 42],
    });

    const severityColors: Record<string, (s: string) => string> = {
      critical: chalk.red,
      major: chalk.yellow,
      minor: chalk.cyan,
      cosmetic: chalk.dim,
    };

    for (const bug of bugs) {
      const title = bug.title.length > 40 ? bug.title.slice(0, 37) + '...' : bug.title;
      const sevColor = severityColors[bug.severity] || chalk.white;
      table.push([
        bug.id,
        sevColor(bug.severity),
        bug.priority,
        bug.category,
        String(bug.source_phase || '-'),
        title,
      ]);
    }

    return table.toString();
  }
}
