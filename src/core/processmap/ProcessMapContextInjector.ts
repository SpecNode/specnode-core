/**
 * ProcessMapContextInjector — Inject ProcessMap context into planning prompts.
 *
 * Follows the LessonInjector pattern:
 *   1. Load process maps from .specnode/process-maps/
 *   2. Extract relevant actors, triggers, data flows
 *   3. Format as <process_context> XML within token budget
 *
 * Used by PlanEngine and phase discussion to provide process awareness.
 */

import { ProcessMapBuilder } from './ProcessMapBuilder.js';
import type { ProcessMap, Actor, Trigger, ProcessNode } from './types.js';

export interface ProcessContextResult {
  xml: string;
  mapCount: number;
  nodeCount: number;
  mapsUsed: string[];
}

export class ProcessMapContextInjector {
  private readonly builder: ProcessMapBuilder;

  constructor(builder?: ProcessMapBuilder) {
    this.builder = builder ?? new ProcessMapBuilder();
  }

  /**
   * Get process context XML for injection into planning prompts.
   *
   * @param maxTokens - Maximum token budget (default: 2000). ~4 chars per token.
   * @returns ProcessContextResult with XML string and metadata.
   */
  getProcessContext(maxTokens: number = 2000): ProcessContextResult {
    const mapNames = this.builder.listMaps();
    if (mapNames.length === 0) {
      return { xml: '', mapCount: 0, nodeCount: 0, mapsUsed: [] };
    }

    const maps: ProcessMap[] = [];
    for (const name of mapNames) {
      const map = this.builder.readMap(name);
      if (map) maps.push(map);
    }

    if (maps.length === 0) {
      return { xml: '', mapCount: 0, nodeCount: 0, mapsUsed: [] };
    }

    // Format within budget
    const maxChars = maxTokens * 4;
    let totalNodeCount = 0;
    const mapsUsed: string[] = [];
    const sections: string[] = [];

    for (const map of maps) {
      const section = this._formatMapSection(map);
      if (sections.join('\n').length + section.length > maxChars) break;
      sections.push(section);
      totalNodeCount += map.nodes.length;
      mapsUsed.push(map.name);
    }

    if (sections.length === 0) {
      return { xml: '', mapCount: 0, nodeCount: 0, mapsUsed: [] };
    }

    const xml = `<process_context>\n${sections.join('\n')}\n</process_context>`;

    return {
      xml,
      mapCount: mapsUsed.length,
      nodeCount: totalNodeCount,
      mapsUsed,
    };
  }

  /**
   * Get context for a specific process map.
   */
  getMapContext(mapName: string, maxTokens: number = 1000): ProcessContextResult {
    const map = this.builder.readMap(mapName);
    if (!map) {
      return { xml: '', mapCount: 0, nodeCount: 0, mapsUsed: [] };
    }

    const section = this._formatMapSection(map);
    const xml = `<process_context>\n${section}\n</process_context>`;

    return {
      xml,
      mapCount: 1,
      nodeCount: map.nodes.length,
      mapsUsed: [mapName],
    };
  }

  private _formatMapSection(map: ProcessMap): string {
    const lines: string[] = [];

    lines.push(`  <process_map name="${this._esc(map.name)}" framework="${map.metadata.framework_detected}" source="${map.source}">`);

    // Actors summary
    if (map.actors.length > 0) {
      const actorList = map.actors.map(a => `${a.name} (${a.type})`).join(', ');
      lines.push(`    <actors>${this._esc(actorList)}</actors>`);
    }

    // Triggers summary
    if (map.triggers.length > 0) {
      const triggerList = map.triggers.slice(0, 10).map(t => `${t.name} [${t.type}]`).join(', ');
      lines.push(`    <triggers>${this._esc(triggerList)}</triggers>`);
    }

    // Key nodes (top 15 by importance)
    const keyNodes = map.nodes.slice(0, 15);
    if (keyNodes.length > 0) {
      lines.push('    <nodes>');
      for (const node of keyNodes) {
        const actor = map.actors.find(a => a.id === node.actor_id)?.name ?? 'unknown';
        const refs = node.code_references.length > 0
          ? ` refs="${node.code_references[0].file}:${node.code_references[0].line}"`
          : '';
        lines.push(`      <node name="${this._esc(node.name)}" actor="${this._esc(actor)}"${refs}/>`);
      }
      if (map.nodes.length > 15) {
        lines.push(`      <!-- +${map.nodes.length - 15} more nodes -->`);
      }
      lines.push('    </nodes>');
    }

    // Data flows summary
    if (map.data_flows.length > 0) {
      lines.push('    <data_flows>');
      for (const flow of map.data_flows.slice(0, 10)) {
        const from = map.nodes.find(n => n.id === flow.from_node_id)?.name ?? flow.from_node_id;
        const to = map.nodes.find(n => n.id === flow.to_node_id)?.name ?? flow.to_node_id;
        lines.push(`      <flow from="${this._esc(from)}" to="${this._esc(to)}" type="${this._esc(flow.data_type)}"/>`);
      }
      lines.push('    </data_flows>');
    }

    // Pending suggestions count
    const pendingSuggestions = map.suggestions.filter(s => s.status === 'pending');
    if (pendingSuggestions.length > 0) {
      lines.push(`    <suggestions pending="${pendingSuggestions.length}"/>`);
    }

    lines.push('  </process_map>');
    return lines.join('\n');
  }

  private _esc(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
