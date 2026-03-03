/**
 * ReportGenerator — Audience-specific content assembly layer.
 *
 * Pure static class. Transforms raw ReportData into structured ReportContent
 * with sections tailored to the target audience (developer, lead, stakeholder).
 *
 * Audience filtering is pure computation — no data fetching, no rendering.
 */

import type {
  ReportData,
  ReportOptions,
  ReportContent,
  ReportSection,
  PhaseStatus,
  AttentionItem,
} from './types.js';

export class ReportGenerator {
  /**
   * Generate audience-specific report content from collected data.
   */
  static generate(data: ReportData, options: ReportOptions): ReportContent {
    const title = `Progress Report: ${data.activeMilestone}`;

    let subtitle: string;
    switch (options.audience) {
      case 'developer':
        subtitle = `Developer Report — ${data.collectedAt}`;
        break;
      case 'lead':
        subtitle = `Technical Lead Summary — ${data.collectedAt}`;
        break;
      case 'stakeholder': {
        const date = new Date(data.collectedAt);
        const readable = date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        subtitle = `Project Status Update — ${readable}`;
        break;
      }
    }

    let sections: ReportSection[];
    switch (options.audience) {
      case 'developer':
        sections = ReportGenerator._buildDeveloperSections(data);
        break;
      case 'lead':
        sections = ReportGenerator._buildLeadSections(data);
        break;
      case 'stakeholder':
        sections = ReportGenerator._buildStakeholderSections(data);
        break;
    }

    // Append comparison section if data is available (all audience modes)
    if (data.milestoneComparison) {
      sections.push({
        id: 'comparison',
        title: 'Milestone Comparison',
        content: { type: 'comparison', data: data.milestoneComparison },
      });
    }

    return {
      title,
      subtitle,
      generatedAt: data.collectedAt,
      audience: options.audience,
      sections,
    };
  }

  /**
   * Developer mode: all technical sections.
   */
  private static _buildDeveloperSections(data: ReportData): ReportSection[] {
    const phases = data.activityPhases ?? data.phaseStatuses;
    const sections: ReportSection[] = [
      {
        id: 'milestone-progress',
        title: 'Milestone Progress',
        content: { type: 'milestone-progress', data: data.milestoneProgress },
      },
      {
        id: 'phase-status',
        title: 'Phase Status',
        content: { type: 'phase-table', data: phases },
      },
      {
        id: 'health',
        title: 'Project Health',
        content: { type: 'health-summary', data: { snapshot: data.healthSnapshot, history: data.healthHistory } },
      },
      {
        id: 'todos',
        title: 'Todo Backlog',
        content: { type: 'todo-summary', data: data.todoSummary },
      },
    ];

    if (data.attentionItems.length > 0) {
      sections.push({
        id: 'attention',
        title: 'Attention Items',
        content: { type: 'attention-list', data: data.attentionItems },
      });
    }

    return sections;
  }

  /**
   * Lead mode: filtered phase table, critical+warning attention only.
   */
  private static _buildLeadSections(data: ReportData): ReportSection[] {
    // Filter to incomplete phases + last 3 completed
    const phases = data.activityPhases ?? data.phaseStatuses;
    const incomplete = phases.filter(p => !p.completed);
    const completed = phases.filter(p => p.completed);
    const lastCompleted = completed.slice(-3);
    const leadPhases = [...lastCompleted, ...incomplete];

    // Filter attention to critical+warning only
    const filteredAttention = data.attentionItems.filter(a => a.severity === 'critical' || a.severity === 'warning');

    const sections: ReportSection[] = [
      {
        id: 'milestone-progress',
        title: 'Milestone Progress',
        content: { type: 'milestone-progress', data: data.milestoneProgress },
      },
      {
        id: 'phase-status',
        title: 'Phase Status',
        content: { type: 'phase-table', data: leadPhases },
      },
    ];

    if (filteredAttention.length > 0) {
      sections.push({
        id: 'attention',
        title: 'Attention Items',
        content: { type: 'attention-list', data: filteredAttention },
      });
    }

    sections.push({
      id: 'health',
      title: 'Project Health',
      content: { type: 'health-summary', data: { snapshot: data.healthSnapshot, history: data.healthHistory } },
    });

    return sections;
  }

  /**
   * Stakeholder mode: plain-language text sections only.
   * No jargon: no "BOM", "DAG", "verification rate", "composite score", "rating band", "throughput ratio".
   */
  private static _buildStakeholderSections(data: ReportData): ReportSection[] {
    return [
      {
        id: 'shipped',
        title: "What We've Shipped",
        content: { type: 'text', data: ReportGenerator._buildShippedNarrative(data) },
      },
      {
        id: 'upcoming',
        title: "What's Next",
        content: { type: 'text', data: ReportGenerator._buildUpcomingNarrative(data) },
      },
      {
        id: 'health',
        title: 'Project Health',
        content: { type: 'text', data: ReportGenerator._buildHealthNarrative(data) },
      },
      {
        id: 'attention',
        title: 'Items Needing Attention',
        content: { type: 'text', data: ReportGenerator._buildAttentionNarrative(data) },
      },
    ];
  }

  private static _buildShippedNarrative(data: ReportData): string {
    const phases = data.activityPhases ?? data.phaseStatuses;
    const completed = phases.filter(p => p.completed);
    if (completed.length === 0) {
      return 'No features have shipped yet in this milestone.';
    }

    const total = phases.length;
    const last3 = completed.slice(-3).map(p => p.name);
    const nameList = last3.length === 1
      ? `'${last3[0]}'`
      : last3.slice(0, -1).map(n => `'${n}'`).join(', ') + ` and '${last3[last3.length - 1]}'`;

    return `We have completed ${completed.length} of ${total} planned features in this milestone. The most recently shipped ${last3.length === 1 ? 'feature is' : 'features are'} ${nameList}.`;
  }

  private static _buildUpcomingNarrative(data: ReportData): string {
    const phases = data.activityPhases ?? data.phaseStatuses;
    const incomplete = phases.filter(p => !p.completed);
    if (incomplete.length === 0) {
      return 'All planned features have been completed in this milestone.';
    }

    const next = incomplete[0];
    return `The next feature to be built is '${next.name}'. There ${incomplete.length === 1 ? 'is 1 feature' : `are ${incomplete.length} features`} remaining in this milestone.`;
  }

  private static _buildHealthNarrative(data: ReportData): string {
    if (!data.healthSnapshot) {
      return 'Health data is not yet available.';
    }

    switch (data.healthSnapshot.ratingBand) {
      case 'Excellent':
        return 'The project is in excellent shape.';
      case 'Healthy':
        return 'The project is in good shape.';
      case 'Attention':
        return 'The project needs some attention.';
      case 'Unhealthy':
        return 'The project is at risk and needs immediate attention.';
    }
  }

  private static _buildAttentionNarrative(data: ReportData): string {
    const critical = data.attentionItems.filter(a => a.severity === 'critical');
    if (critical.length === 0) {
      return 'There are no critical issues at this time.';
    }

    const lines = critical.map(item => {
      // Translate to plain language
      if (item.message.includes('Unhealthy')) {
        return 'Attention: Project health has declined below acceptable levels.';
      }
      return `Attention: ${item.message.replace(/\(\d+\/\d+\)/, '').trim()}.`;
    });

    return lines.join(' ');
  }
}
