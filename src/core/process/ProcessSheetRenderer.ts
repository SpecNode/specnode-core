/**
 * ProcessSheetRenderer — Markdown process sheet generation.
 *
 * Generates human-readable Markdown with header, workflow table,
 * 3-factor risk assessment [H:C4-5], and approval instructions.
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProcessManifest, ProcessStep, ProcessConfig } from './types.js';
import { DEFAULT_PROCESS_CONFIG } from './types.js';

const STATUS_ICONS: Record<string, string> = {
  complete: '\u2705',
  running: '\u23F3',
  failed: '\u274C',
  skipped: '\u26D4',
  interrupted: '\u23F8',
  pending: '\u26AA',
};

export class ProcessSheetRenderer {
  private readonly config: ProcessConfig;

  constructor(config?: Partial<ProcessConfig>) {
    this.config = { ...DEFAULT_PROCESS_CONFIG, ...config };
  }

  render(manifest: ProcessManifest): string {
    const servers = [...new Set(manifest.steps.map((s) => s.server))];
    const lines: string[] = [];

    lines.push(`# Process Sheet: ${manifest.name}`);
    lines.push('');
    lines.push(`**Description:** ${manifest.description}`);
    lines.push(`**Status:** ${manifest.status}`);
    lines.push(`**Servers:** ${servers.join(', ')}`);
    lines.push(`**Steps:** ${manifest.steps.length}`);
    lines.push(`**Created:** ${manifest.created_at}`);
    lines.push('');
    lines.push('## Workflow Steps');
    lines.push('');
    lines.push('| # | Step | Tool | Server | Parameters |');
    lines.push('|---|------|------|--------|------------|');
    for (const step of manifest.steps) {
      const params = this._formatParameters(step.parameters);
      lines.push(`| ${step.id} | ${step.name} | ${step.tool} | ${step.server} | ${params} |`);
    }
    lines.push('');
    lines.push('## Risk Assessment');
    lines.push('');
    const risks = this._assessRisks(manifest);
    for (const risk of risks) lines.push(`- ${risk}`);
    lines.push('');

    const activeSteps = manifest.steps.filter((s) => s.tool !== 'UNMATCHED' && s.status !== 'skipped').length;
    lines.push(`**Estimated execution time:** ~${activeSteps * 5} seconds`);
    lines.push('');
    lines.push('## Approval');
    lines.push('');
    lines.push('Review the steps above. To execute this process, run:');
    lines.push('```bash');
    lines.push(`sn process resume ${manifest.name}`);
    lines.push('```');
    lines.push('');

    return lines.join('\n');
  }

  writeSheet(manifest: ProcessManifest): string {
    const dir = this.config.manifest_dir;
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const sheetPath = join(dir, `${manifest.name}-sheet.md`);
    writeFileSync(sheetPath, this.render(manifest), 'utf-8');
    return sheetPath;
  }

  renderStatus(manifest: ProcessManifest): string {
    const lines: string[] = [];
    lines.push(`## Status: ${manifest.name}`);
    lines.push(`**Overall:** ${manifest.status}`);
    lines.push('');
    const completed = manifest.steps.filter((s) => s.status === 'complete').length;
    lines.push(`**Progress:** ${completed}/${manifest.steps.length} steps complete`);
    lines.push('');
    for (const step of manifest.steps) {
      const icon = STATUS_ICONS[step.status] ?? '\u2753';
      const duration = this._computeDuration(step);
      const durationStr = duration ? ` (${duration})` : '';
      const errorStr = step.error ? ` — Error: ${step.error}` : '';
      lines.push(`${icon} **${step.id}:** ${step.name} [${step.status}]${durationStr}${errorStr}`);
    }
    return lines.join('\n');
  }

  private _assessRisks(manifest: ProcessManifest): string[] {
    const risks: string[] = [];
    const unmatchedCount = manifest.steps.filter((s) => s.tool === 'UNMATCHED' || s.status === 'skipped').length;
    if (unmatchedCount > 0) risks.push(`\u26A0\uFE0F ${unmatchedCount} step(s) have unmatched or skipped tools — review before executing.`);
    const placeholderCount = manifest.steps.filter((s) => Object.values(s.parameters).some((v) => typeof v === 'string' && v.startsWith('<REQUIRED:'))).length;
    if (placeholderCount > 0) risks.push(`\u26A0\uFE0F ${placeholderCount} step(s) have placeholder parameters that need values.`);
    const uniqueServers = new Set(manifest.steps.map((s) => s.server));
    if (uniqueServers.size > 3) risks.push(`\u26A0\uFE0F ${uniqueServers.size} different MCP servers involved — verify all are connected.`);
    if (risks.length === 0) {
      risks.push('\u2705 All tools verified available');
      risks.push('\u2705 No unresolved parameters');
    }
    return risks;
  }

  private _formatParameters(params: Record<string, unknown>): string {
    const entries = Object.entries(params);
    if (entries.length === 0) return '(none)';
    const displayed = entries.slice(0, 3).map(([k, v]) => {
      const val = String(v);
      return `${k}: ${val.length > 30 ? val.slice(0, 27) + '...' : val}`;
    });
    if (entries.length > 3) displayed.push(`+${entries.length - 3} more`);
    return displayed.join(', ');
  }

  private _computeDuration(step: ProcessStep): string | null {
    if (!step.started_at || !step.completed_at) return null;
    const ms = new Date(step.completed_at).getTime() - new Date(step.started_at).getTime();
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  }
}
