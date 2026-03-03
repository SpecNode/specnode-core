import { describe, it, expect } from 'vitest';
import { ProcessMapRenderer } from './ProcessMapRenderer.js';
import type { ProcessMap, ProcessSuggestion } from './types.js';

function makeMap(overrides?: Partial<ProcessMap>): ProcessMap {
  return {
    schema_version: 1,
    name: 'test-map',
    description: 'Test process map',
    source: 'extracted',
    actors: [
      { id: 'actor-system', name: 'System', type: 'system', description: 'The app' },
      { id: 'actor-user', name: 'User', type: 'user', description: 'End user' },
    ],
    triggers: [
      { id: 'trigger-http', name: 'HTTP GET', type: 'http', source: 'external', description: 'GET request' },
    ],
    nodes: [
      { id: 'node-0', name: 'GET /users', description: 'List users', actor_id: 'actor-system', code_references: [{ file: 'src/api.ts', line: 10 }], failure_modes: [], observability: [] },
      { id: 'node-1', name: 'GET /health', description: 'Health check', actor_id: 'actor-system', code_references: [], failure_modes: [], observability: [] },
    ],
    data_flows: [],
    decision_points: [],
    suggestions: [],
    metadata: {
      framework_detected: 'express',
      confidence_summary: { routes: 2 },
      total_code_references: 1,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    },
    ...overrides,
  };
}

describe('ProcessMapRenderer', () => {
  const renderer = new ProcessMapRenderer();

  describe('renderMarkdown', () => {
    it('includes header with map name', () => {
      const md = renderer.renderMarkdown(makeMap());
      expect(md).toContain('# Process Map: test-map');
    });

    it('includes actor table', () => {
      const md = renderer.renderMarkdown(makeMap());
      expect(md).toContain('## Actors');
      expect(md).toContain('System');
      expect(md).toContain('User');
    });

    it('includes trigger table', () => {
      const md = renderer.renderMarkdown(makeMap());
      expect(md).toContain('## Triggers');
      expect(md).toContain('HTTP GET');
    });

    it('includes process nodes table', () => {
      const md = renderer.renderMarkdown(makeMap());
      expect(md).toContain('## Process Nodes');
      expect(md).toContain('GET /users');
    });

    it('includes flowchart', () => {
      const md = renderer.renderMarkdown(makeMap());
      expect(md).toContain('## Flowchart');
      expect(md).toContain('```mermaid');
      expect(md).toContain('graph TD');
    });

    it('includes sequence diagram with multiple actors', () => {
      const md = renderer.renderMarkdown(makeMap());
      expect(md).toContain('## Sequence Diagram');
      expect(md).toContain('sequenceDiagram');
    });

    it('includes data flows section when present', () => {
      const map = makeMap({
        data_flows: [{ id: 'flow-0', from_node_id: 'node-0', to_node_id: 'node-1', data_type: 'JSON', description: 'User list' }],
      });
      const md = renderer.renderMarkdown(map);
      expect(md).toContain('## Data Flows');
      expect(md).toContain('JSON');
    });

    it('includes suggestions when present', () => {
      const map = makeMap({
        suggestions: [{
          id: 'sug-1', category: 'security', priority: 'high',
          title: 'Add auth', description: 'No auth detected',
          affected_nodes: [], status: 'pending',
        }],
      });
      const md = renderer.renderMarkdown(map);
      expect(md).toContain('## Suggestions');
      expect(md).toContain('Add auth');
    });
  });

  describe('renderMermaidFlowchart', () => {
    it('generates valid mermaid graph', () => {
      const mermaid = renderer.renderMermaidFlowchart(makeMap());
      expect(mermaid).toContain('```mermaid');
      expect(mermaid).toContain('graph TD');
      expect(mermaid).toContain('```');
    });

    it('groups nodes by actor as subgraphs', () => {
      const mermaid = renderer.renderMermaidFlowchart(makeMap());
      expect(mermaid).toContain('subgraph');
      expect(mermaid).toContain('System');
    });

    it('renders data flow edges', () => {
      const map = makeMap({
        data_flows: [{ id: 'flow-0', from_node_id: 'node-0', to_node_id: 'node-1', data_type: 'JSON', description: 'Data' }],
      });
      const mermaid = renderer.renderMermaidFlowchart(map);
      expect(mermaid).toContain('-->');
      expect(mermaid).toContain('JSON');
    });
  });

  describe('renderMermaidSequence', () => {
    it('generates valid sequence diagram', () => {
      const seq = renderer.renderMermaidSequence(makeMap());
      expect(seq).toContain('sequenceDiagram');
      expect(seq).toContain('participant');
    });
  });

  describe('renderDataFlowDiagram', () => {
    it('shows no-data message for empty flows', () => {
      const d = renderer.renderDataFlowDiagram(makeMap());
      expect(d).toContain('No data flows defined');
    });

    it('renders data flow edges', () => {
      const map = makeMap({
        data_flows: [{ id: 'flow-0', from_node_id: 'node-0', to_node_id: 'node-1', data_type: 'JSON', description: 'Data' }],
      });
      const d = renderer.renderDataFlowDiagram(map);
      expect(d).toContain('graph LR');
      expect(d).toContain('JSON');
    });
  });

  describe('renderStatus', () => {
    it('shows summary info', () => {
      const status = renderer.renderStatus(makeMap());
      expect(status).toContain('test-map');
      expect(status).toContain('express');
      expect(status).toContain('Actors: 2');
      expect(status).toContain('Nodes: 2');
    });
  });

  describe('renderSuggestions', () => {
    it('returns "No suggestions" for empty list', () => {
      expect(renderer.renderSuggestions([])).toBe('No suggestions.');
    });

    it('groups by category', () => {
      const suggestions: ProcessSuggestion[] = [
        { id: 'sug-1', category: 'security', priority: 'high', title: 'Add auth', description: 'Desc', affected_nodes: [], status: 'pending' },
        { id: 'sug-2', category: 'performance', priority: 'medium', title: 'Add cache', description: 'Desc', affected_nodes: [], status: 'pending' },
      ];
      const output = renderer.renderSuggestions(suggestions);
      expect(output).toContain('[SEC]');
      expect(output).toContain('[PERF]');
    });

    it('sorts by priority within category', () => {
      const suggestions: ProcessSuggestion[] = [
        { id: 'sug-1', category: 'security', priority: 'low', title: 'Low', description: 'D', affected_nodes: [], status: 'pending' },
        { id: 'sug-2', category: 'security', priority: 'critical', title: 'Critical', description: 'D', affected_nodes: [], status: 'pending' },
      ];
      const output = renderer.renderSuggestions(suggestions);
      const critIdx = output.indexOf('CRITICAL');
      const lowIdx = output.indexOf('LOW');
      expect(critIdx).toBeLessThan(lowIdx);
    });
  });
});
