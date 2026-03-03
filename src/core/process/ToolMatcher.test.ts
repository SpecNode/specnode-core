import { describe, it, expect } from 'vitest';
import { ToolMatcher } from './ToolMatcher.js';
import type { AdaptedTool } from '../connectivity/mcp/ToolAdapter.js';
import type { IntentStep, ToolMatch } from './types.js';

function makeIntentStep(overrides: Partial<IntentStep> = {}): IntentStep {
  return {
    name: 'Test Step',
    suggested_tool: 'create_issue',
    suggested_server: 'github',
    suggested_parameters: { title: 'Test' },
    confidence: 'high',
    alternatives: [],
    ...overrides,
  };
}

function makeAdaptedTool(name: string, desc = 'A tool'): AdaptedTool {
  return { name, description: desc, parameters: {} as AdaptedTool['parameters'] };
}

describe('ToolMatcher', () => {
  const matcher = new ToolMatcher();

  it('matches tool on correct server (exact match)', () => {
    const step = makeIntentStep({ suggested_tool: 'create_issue', suggested_server: 'github' });
    const map = new Map<string, AdaptedTool[]>([
      ['github', [makeAdaptedTool('create_issue')]],
    ]);
    const results = matcher.matchTools([step], map);
    expect(results).toHaveLength(1);
    expect(results[0].matched).toBe(true);
    expect(results[0].tool_name).toBe('create_issue');
    expect(results[0].server_name).toBe('github');
  });

  it('cross-server lookup when server is wrong but tool exists elsewhere', () => {
    const step = makeIntentStep({ suggested_tool: 'create_issue', suggested_server: 'wrong-server' });
    const map = new Map<string, AdaptedTool[]>([
      ['github', [makeAdaptedTool('create_issue')]],
    ]);
    const results = matcher.matchTools([step], map);
    expect(results[0].matched).toBe(true);
    expect(results[0].server_name).toBe('github');
  });

  it('returns unmatched when tool does not exist on any server', () => {
    const step = makeIntentStep({ suggested_tool: 'nonexistent_tool' });
    const map = new Map<string, AdaptedTool[]>([
      ['github', [makeAdaptedTool('create_issue')]],
    ]);
    const results = matcher.matchTools([step], map);
    expect(results[0].matched).toBe(false);
    expect(results[0].tool_name).toBeNull();
    expect(results[0].server_name).toBeNull();
    expect(results[0].errors.length).toBeGreaterThan(0);
  });

  it('finds tool on different server via cross-server lookup', () => {
    const step = makeIntentStep({ suggested_tool: 'send_message', suggested_server: 'github' });
    const map = new Map<string, AdaptedTool[]>([
      ['github', [makeAdaptedTool('create_issue')]],
      ['slack', [makeAdaptedTool('send_message')]],
    ]);
    const results = matcher.matchTools([step], map);
    expect(results[0].matched).toBe(true);
    expect(results[0].tool_name).toBe('send_message');
    expect(results[0].server_name).toBe('slack');
  });

  it('fuzzy matches on same server (createissue -> create_issue)', () => {
    const step = makeIntentStep({ suggested_tool: 'createissue', suggested_server: 'github' });
    const map = new Map<string, AdaptedTool[]>([
      ['github', [makeAdaptedTool('create_issue')]],
    ]);
    const results = matcher.matchTools([step], map);
    expect(results[0].matched).toBe(true);
    expect(results[0].tool_name).toBe('create_issue');
  });

  it('handles multiple steps with mixed results', () => {
    const steps = [
      makeIntentStep({ suggested_tool: 'create_issue', suggested_server: 'github' }),
      makeIntentStep({ suggested_tool: 'nonexistent', suggested_server: 'github' }),
      makeIntentStep({ suggested_tool: 'send_message', suggested_server: 'slack' }),
    ];
    const map = new Map<string, AdaptedTool[]>([
      ['github', [makeAdaptedTool('create_issue')]],
      ['slack', [makeAdaptedTool('send_message')]],
    ]);
    const results = matcher.matchTools(steps, map);
    expect(results).toHaveLength(3);
    expect(results[0].matched).toBe(true);
    expect(results[1].matched).toBe(false);
    expect(results[2].matched).toBe(true);
  });

  it('handles empty steps list', () => {
    const map = new Map<string, AdaptedTool[]>([
      ['github', [makeAdaptedTool('create_issue')]],
    ]);
    const results = matcher.matchTools([], map);
    expect(results).toHaveLength(0);
  });

  it('handles empty server map', () => {
    const step = makeIntentStep();
    const map = new Map<string, AdaptedTool[]>();
    const results = matcher.matchTools([step], map);
    expect(results[0].matched).toBe(false);
  });

  it('preserves intent_step reference in match result', () => {
    const step = makeIntentStep({ name: 'Custom Step Name' });
    const map = new Map<string, AdaptedTool[]>([
      ['github', [makeAdaptedTool('create_issue')]],
    ]);
    const results = matcher.matchTools([step], map);
    expect(results[0].intent_step).toBe(step);
    expect(results[0].intent_step.name).toBe('Custom Step Name');
  });

  describe('summarize', () => {
    it('computes match statistics correctly', () => {
      const matches: ToolMatch[] = [
        { intent_step: makeIntentStep(), matched: true, tool_name: 'a', server_name: 's', errors: [] },
        { intent_step: makeIntentStep(), matched: false, tool_name: null, server_name: null, errors: ['err'] },
        { intent_step: makeIntentStep(), matched: true, tool_name: 'b', server_name: 's', errors: [] },
      ];
      const stats = ToolMatcher.summarize(matches);
      expect(stats.total).toBe(3);
      expect(stats.matched).toBe(2);
      expect(stats.unmatched).toBe(1);
      expect(stats.matchRate).toBeCloseTo(2 / 3);
    });

    it('handles empty matches', () => {
      const stats = ToolMatcher.summarize([]);
      expect(stats.total).toBe(0);
      expect(stats.matched).toBe(0);
      expect(stats.matchRate).toBe(0);
    });
  });
});
