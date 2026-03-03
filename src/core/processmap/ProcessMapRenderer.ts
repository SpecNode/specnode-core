/**
 * ProcessMapRenderer — Markdown, Mermaid, and terminal rendering for ProcessMaps.
 *
 * Output modes:
 *   - renderMarkdown()         → Full PROCESSES.md with tables + diagrams
 *   - renderMermaidFlowchart() → graph TD with actors as subgraphs
 *   - renderMermaidSequence()  → sequenceDiagram for actor interactions
 *   - renderDataFlowDiagram()  → Data transformation focused diagram
 *   - renderStatus()           → Terminal summary
 *   - renderSuggestions()      → Grouped by category
 */

import type {
  ProcessMap,
  ProcessSuggestion,
  SuggestionCategory,
} from './types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_]/g, '_');
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 3) + '...' : s;
}

const CATEGORY_ICONS: Record<SuggestionCategory, string> = {
  'error-handling': 'ERR',
  'performance': 'PERF',
  'security': 'SEC',
  'observability': 'OBS',
  'maintainability': 'MAINT',
};

// ---------------------------------------------------------------------------
// ProcessMapRenderer
// ---------------------------------------------------------------------------

export class ProcessMapRenderer {
  /**
   * Full Markdown document with all sections.
   */
  renderMarkdown(map: ProcessMap): string {
    const lines: string[] = [];

    lines.push(`# Process Map: ${map.name}`);
    lines.push('');
    lines.push(`**Description:** ${map.description}`);
    lines.push(`**Source:** ${map.source}`);
    lines.push(`**Framework:** ${map.metadata.framework_detected}`);
    lines.push(`**Nodes:** ${map.nodes.length} | **Actors:** ${map.actors.length} | **Triggers:** ${map.triggers.length}`);
    lines.push(`**Created:** ${map.metadata.created_at}`);
    lines.push('');

    // Actor table
    lines.push('## Actors');
    lines.push('');
    lines.push('| ID | Name | Type | Description |');
    lines.push('|---|------|------|-------------|');
    for (const actor of map.actors) {
      lines.push(`| ${actor.id} | ${actor.name} | ${actor.type} | ${actor.description} |`);
    }
    lines.push('');

    // Trigger table
    if (map.triggers.length > 0) {
      lines.push('## Triggers');
      lines.push('');
      lines.push('| ID | Name | Type | Source | Description |');
      lines.push('|---|------|------|--------|-------------|');
      for (const trigger of map.triggers) {
        lines.push(`| ${trigger.id} | ${trigger.name} | ${trigger.type} | ${trigger.source} | ${trigger.description} |`);
      }
      lines.push('');
    }

    // Process nodes table
    lines.push('## Process Nodes');
    lines.push('');
    lines.push('| ID | Name | Actor | Code Refs | Failure Modes |');
    lines.push('|---|------|-------|-----------|---------------|');
    for (const node of map.nodes) {
      const actor = map.actors.find(a => a.id === node.actor_id)?.name ?? node.actor_id;
      const refs = node.code_references.length;
      const failures = node.failure_modes.length;
      lines.push(`| ${node.id} | ${truncate(node.name, 40)} | ${actor} | ${refs} | ${failures} |`);
    }
    lines.push('');

    // Data flows
    if (map.data_flows.length > 0) {
      lines.push('## Data Flows');
      lines.push('');
      lines.push('| From | To | Type | Description |');
      lines.push('|------|-----|------|-------------|');
      for (const flow of map.data_flows) {
        const from = map.nodes.find(n => n.id === flow.from_node_id)?.name ?? flow.from_node_id;
        const to = map.nodes.find(n => n.id === flow.to_node_id)?.name ?? flow.to_node_id;
        lines.push(`| ${truncate(from, 25)} | ${truncate(to, 25)} | ${flow.data_type} | ${flow.description} |`);
      }
      lines.push('');
    }

    // Decision points
    if (map.decision_points.length > 0) {
      lines.push('## Decision Points');
      lines.push('');
      for (const dp of map.decision_points) {
        const node = map.nodes.find(n => n.id === dp.node_id)?.name ?? dp.node_id;
        lines.push(`### ${node}: ${dp.description}`);
        lines.push('');
        for (const cond of dp.conditions) {
          const target = map.nodes.find(n => n.id === cond.target_node_id)?.name ?? cond.target_node_id;
          lines.push(`- **${cond.label}** → ${target}`);
        }
        lines.push('');
      }
    }

    // Flowchart
    lines.push('## Flowchart');
    lines.push('');
    lines.push(this.renderMermaidFlowchart(map));
    lines.push('');

    // Sequence diagram (only if multiple actors)
    if (map.actors.length > 1) {
      lines.push('## Sequence Diagram');
      lines.push('');
      lines.push(this.renderMermaidSequence(map));
      lines.push('');
    }

    // Suggestions summary
    if (map.suggestions.length > 0) {
      lines.push('## Suggestions');
      lines.push('');
      lines.push(this.renderSuggestions(map.suggestions));
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Mermaid flowchart with actors as subgraphs.
   */
  renderMermaidFlowchart(map: ProcessMap): string {
    const lines: string[] = [];
    lines.push('```mermaid');
    lines.push('graph TD');

    // Group nodes by actor
    const actorNodes = new Map<string, typeof map.nodes>();
    for (const node of map.nodes) {
      const group = actorNodes.get(node.actor_id) ?? [];
      group.push(node);
      actorNodes.set(node.actor_id, group);
    }

    // Render subgraphs per actor
    for (const [actorId, nodes] of actorNodes) {
      const actor = map.actors.find(a => a.id === actorId);
      const label = actor?.name ?? actorId;
      lines.push(`  subgraph ${sanitizeId(actorId)}["${label}"]`);
      for (const node of nodes) {
        const nodeId = sanitizeId(node.id);
        const nodeLabel = truncate(node.name, 30);
        lines.push(`    ${nodeId}["${nodeLabel}"]`);
      }
      lines.push('  end');
    }

    // Render data flow edges
    for (const flow of map.data_flows) {
      const from = sanitizeId(flow.from_node_id);
      const to = sanitizeId(flow.to_node_id);
      lines.push(`  ${from} -->|${truncate(flow.data_type, 15)}| ${to}`);
    }

    // Render decision point edges
    for (const dp of map.decision_points) {
      const from = sanitizeId(dp.node_id);
      for (const cond of dp.conditions) {
        const to = sanitizeId(cond.target_node_id);
        lines.push(`  ${from} -->|${truncate(cond.label, 15)}| ${to}`);
      }
    }

    // If no data flows or decisions, connect sequential nodes
    if (map.data_flows.length === 0 && map.decision_points.length === 0 && map.nodes.length > 1) {
      for (let i = 0; i < map.nodes.length - 1; i++) {
        const from = sanitizeId(map.nodes[i].id);
        const to = sanitizeId(map.nodes[i + 1].id);
        lines.push(`  ${from} --> ${to}`);
      }
    }

    lines.push('```');
    return lines.join('\n');
  }

  /**
   * Mermaid sequence diagram showing actor interactions.
   */
  renderMermaidSequence(map: ProcessMap): string {
    const lines: string[] = [];
    lines.push('```mermaid');
    lines.push('sequenceDiagram');

    // Declare participants
    for (const actor of map.actors) {
      lines.push(`  participant ${sanitizeId(actor.id)} as ${actor.name}`);
    }

    // Show data flows as messages between actors
    for (const flow of map.data_flows) {
      const fromNode = map.nodes.find(n => n.id === flow.from_node_id);
      const toNode = map.nodes.find(n => n.id === flow.to_node_id);
      if (fromNode && toNode) {
        const from = sanitizeId(fromNode.actor_id);
        const to = sanitizeId(toNode.actor_id);
        if (from !== to) {
          lines.push(`  ${from}->>+${to}: ${truncate(flow.description, 30)}`);
        }
      }
    }

    // If no data flows, show nodes as activations
    if (map.data_flows.length === 0) {
      for (const node of map.nodes.slice(0, 20)) {
        const actorId = sanitizeId(node.actor_id);
        lines.push(`  Note over ${actorId}: ${truncate(node.name, 25)}`);
      }
    }

    lines.push('```');
    return lines.join('\n');
  }

  /**
   * Data flow focused Mermaid diagram.
   */
  renderDataFlowDiagram(map: ProcessMap): string {
    if (map.data_flows.length === 0) {
      return '```mermaid\ngraph LR\n  no_data["No data flows defined"]\n```';
    }

    const lines: string[] = [];
    lines.push('```mermaid');
    lines.push('graph LR');

    for (const flow of map.data_flows) {
      const fromNode = map.nodes.find(n => n.id === flow.from_node_id);
      const toNode = map.nodes.find(n => n.id === flow.to_node_id);
      const from = sanitizeId(flow.from_node_id);
      const to = sanitizeId(flow.to_node_id);
      const fromLabel = fromNode ? truncate(fromNode.name, 20) : flow.from_node_id;
      const toLabel = toNode ? truncate(toNode.name, 20) : flow.to_node_id;

      lines.push(`  ${from}["${fromLabel}"] -->|${flow.data_type}| ${to}["${toLabel}"]`);
    }

    lines.push('```');
    return lines.join('\n');
  }

  /**
   * Terminal-friendly status summary.
   */
  renderStatus(map: ProcessMap): string {
    const lines: string[] = [];

    lines.push(`Process Map: ${map.name}`);
    lines.push(`  Source: ${map.source} | Framework: ${map.metadata.framework_detected}`);
    lines.push(`  Actors: ${map.actors.length} | Triggers: ${map.triggers.length} | Nodes: ${map.nodes.length}`);
    lines.push(`  Data Flows: ${map.data_flows.length} | Decisions: ${map.decision_points.length}`);
    lines.push(`  Suggestions: ${map.suggestions.length} (${map.suggestions.filter(s => s.status === 'pending').length} pending)`);
    lines.push(`  Code Refs: ${map.metadata.total_code_references}`);
    lines.push(`  Updated: ${map.metadata.updated_at}`);

    return lines.join('\n');
  }

  /**
   * Suggestions grouped by category.
   */
  renderSuggestions(suggestions: ProcessSuggestion[]): string {
    if (suggestions.length === 0) return 'No suggestions.';

    // Group by category
    const groups = new Map<SuggestionCategory, ProcessSuggestion[]>();
    for (const s of suggestions) {
      const group = groups.get(s.category) ?? [];
      group.push(s);
      groups.set(s.category, group);
    }

    const lines: string[] = [];

    for (const [category, items] of groups) {
      const icon = CATEGORY_ICONS[category] ?? category;
      lines.push(`### [${icon}] ${category}`);
      lines.push('');

      // Sort by priority
      const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      items.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

      for (const item of items) {
        const statusIcon = item.status === 'accepted' ? '[x]' : item.status === 'dismissed' ? '[-]' : '[ ]';
        lines.push(`- ${statusIcon} **${item.priority.toUpperCase()}** ${item.title} (${item.id})`);
        lines.push(`  ${item.description}`);
        if (item.affected_nodes.length > 0) {
          lines.push(`  Affects: ${item.affected_nodes.join(', ')}`);
        }
      }
      lines.push('');
    }

    return lines.join('\n');
  }
}
