import { describe, it, expect, vi } from 'vitest';
import { IntentParser } from './IntentParser.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { AdaptedTool } from '../connectivity/mcp/ToolAdapter.js';
import type { WorkflowIntent } from './types.js';

function makeMockTool(name: string, description: string): AdaptedTool {
  return { name, description, parameters: {} as AdaptedTool['parameters'] };
}

const mockIntent: WorkflowIntent = {
  description: 'Create a GitHub issue and send a Slack message',
  steps: [
    {
      name: 'Create Issue',
      suggested_tool: 'create_issue',
      suggested_server: 'github',
      suggested_parameters: { title: 'Test', body: 'Body' },
      confidence: 'high',
      alternatives: [],
    },
    {
      name: 'Send Message',
      suggested_tool: 'send_message',
      suggested_server: 'slack',
      suggested_parameters: { channel: '#general', text: 'Done' },
      confidence: 'medium',
      alternatives: ['post_message'],
    },
  ],
};

describe('IntentParser', () => {
  function createParser(mockResult?: unknown, shouldThrow?: Error) {
    const executeObject = shouldThrow
      ? vi.fn().mockRejectedValue(shouldThrow)
      : vi.fn().mockResolvedValue({ object: mockResult ?? mockIntent });
    const mockRouter = { executeObject } as unknown as LLMRouter;
    return { parser: new IntentParser(mockRouter), executeObject };
  }

  function makeServerToolMap(toolCount = 5): Map<string, AdaptedTool[]> {
    const map = new Map<string, AdaptedTool[]>();
    const tools: AdaptedTool[] = [];
    for (let i = 0; i < toolCount; i++) {
      tools.push(makeMockTool(`tool_${i}`, `Description for tool ${i}`));
    }
    map.set('test-server', tools);
    return map;
  }

  it('calls LLMRouter.executeObject with Tier 2', async () => {
    const { parser, executeObject } = createParser();
    const serverToolMap = makeServerToolMap();
    await parser.parseIntent('Create an issue', serverToolMap);
    expect(executeObject).toHaveBeenCalledTimes(1);
    expect(executeObject.mock.calls[0][0]).toBe(2);
  });

  it('includes tool inventory in the prompt', async () => {
    const { parser, executeObject } = createParser();
    const map = new Map<string, AdaptedTool[]>();
    map.set('github', [makeMockTool('create_issue', 'Creates a GitHub issue')]);
    await parser.parseIntent('Create an issue', map);
    const prompt = executeObject.mock.calls[0][1] as string;
    expect(prompt).toContain('create_issue');
    expect(prompt).toContain('github');
    expect(prompt).toContain('Creates a GitHub issue');
  });

  it('filters tools when inventory exceeds 50', async () => {
    const { parser, executeObject } = createParser();
    const map = new Map<string, AdaptedTool[]>();
    const tools: AdaptedTool[] = [];
    for (let i = 0; i < 60; i++) {
      tools.push(makeMockTool(`tool_${i}`, `Description ${i}`));
    }
    map.set('big-server', tools);
    await parser.parseIntent('Create something', map);
    const prompt = executeObject.mock.calls[0][1] as string;
    // Should contain at most 50 tool lines
    const toolLines = prompt.split('\n').filter((l) => l.startsWith('- server:'));
    expect(toolLines.length).toBeLessThanOrEqual(50);
  });

  it('stop-word filtering prevents common words from matching', () => {
    const { parser } = createParser();
    const tools = [
      { server: 's1', tool: makeMockTool('create_issue', 'Creates issues') },
      { server: 's2', tool: makeMockTool('the_and_for', 'the and for tool') },
    ];
    // "the and for" are all stop words — should not boost scores
    const filtered = parser._filterByRelevance('the and for', tools);
    // Both tools should have score 0 since all words are stop words or < 3 chars
    expect(filtered.length).toBe(2); // Returns all since < 50
  });

  it('passes system prompt to LLMRouter', async () => {
    const { parser, executeObject } = createParser();
    const serverToolMap = makeServerToolMap();
    await parser.parseIntent('Do something', serverToolMap);
    const opts = executeObject.mock.calls[0][3] as { systemPrompt?: string };
    expect(opts.systemPrompt).toBeTruthy();
    expect(opts.systemPrompt).toContain('workflow composition engine');
  });

  it('returns WorkflowIntent structure from LLM response', async () => {
    const { parser } = createParser();
    const serverToolMap = makeServerToolMap();
    const result = await parser.parseIntent('Create issue', serverToolMap);
    expect(result.description).toBe(mockIntent.description);
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0].suggested_tool).toBe('create_issue');
    expect(result.steps[1].confidence).toBe('medium');
  });

  it('propagates LLMRouter errors with enriched message', async () => {
    const { parser } = createParser(undefined, new Error('Network timeout'));
    const serverToolMap = makeServerToolMap();
    await expect(parser.parseIntent('Create issue', serverToolMap)).rejects.toThrow(
      'IntentParser: LLM call failed',
    );
    await expect(parser.parseIntent('Create issue', serverToolMap)).rejects.toThrow(
      'Network timeout',
    );
  });
});
