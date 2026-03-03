import { describe, it, expect, beforeEach } from 'vitest';
import { ToolRegistry } from './ToolRegistry.js';
import type { ToolHandler } from './types.js';

function makeHandler(name: string, category = 'test', available = true): ToolHandler {
  return {
    definition: {
      name,
      description: `Test tool: ${name}`,
      category,
      inputSchema: { type: 'object', properties: {} },
    },
    execute: async (input) => ({
      success: true,
      output: { echo: input },
      durationMs: 1,
    }),
    availabilityCheck: () => available,
  };
}

describe('ToolRegistry', () => {
  let registry: ToolRegistry;

  beforeEach(() => {
    ToolRegistry.resetInstance();
    registry = ToolRegistry.getInstance();
  });

  it('is a singleton', () => {
    expect(ToolRegistry.getInstance()).toBe(registry);
  });

  it('registers and retrieves tools', () => {
    registry.register(makeHandler('test:echo'));
    expect(registry.has('test:echo')).toBe(true);
    expect(registry.get('test:echo')!.handler.definition.name).toBe('test:echo');
  });

  it('throws on duplicate registration', () => {
    registry.register(makeHandler('test:dup'));
    expect(() => registry.register(makeHandler('test:dup'))).toThrow('already registered');
  });

  it('unregisters tools', () => {
    registry.register(makeHandler('test:remove'));
    expect(registry.unregister('test:remove')).toBe(true);
    expect(registry.has('test:remove')).toBe(false);
    expect(registry.unregister('test:remove')).toBe(false);
  });

  it('getAvailable filters by category', () => {
    registry.register(makeHandler('a:one', 'alpha'));
    registry.register(makeHandler('b:one', 'beta'));
    registry.register(makeHandler('a:two', 'alpha'));

    const alpha = registry.getAvailable(['alpha']);
    expect(alpha).toHaveLength(2);
    expect(alpha.every(t => t.handler.definition.category === 'alpha')).toBe(true);
  });

  it('getAvailable filters out unavailable tools', () => {
    registry.register(makeHandler('avail', 'test', true));
    registry.register(makeHandler('unavail', 'test', false));

    const available = registry.getAvailable();
    expect(available).toHaveLength(1);
    expect(available[0].handler.definition.name).toBe('avail');
  });

  it('execute dispatches to handler', async () => {
    registry.register(makeHandler('test:exec'));
    const result = await registry.execute('test:exec', { msg: 'hi' });
    expect(result.success).toBe(true);
    expect(result.output).toEqual({ echo: { msg: 'hi' } });
  });

  it('execute returns error for missing tool', async () => {
    const result = await registry.execute('nonexistent', {});
    expect(result.success).toBe(false);
    expect(result.error).toContain('not found');
  });

  it('execute returns error for unavailable tool', async () => {
    registry.register(makeHandler('test:down', 'test', false));
    const result = await registry.execute('test:down', {});
    expect(result.success).toBe(false);
    expect(result.error).toContain('not currently available');
  });

  it('execute catches handler errors', async () => {
    const handler: ToolHandler = {
      definition: { name: 'test:throw', description: 'throws', category: 'test', inputSchema: {} },
      execute: async () => { throw new Error('boom'); },
    };
    registry.register(handler);
    const result = await registry.execute('test:throw', {});
    expect(result.success).toBe(false);
    expect(result.error).toBe('boom');
  });

  it('tracks source on registration', () => {
    registry.register(makeHandler('native:tool'), 'native');
    registry.register(makeHandler('mcp:tool'), 'mcp');

    expect(registry.get('native:tool')!.source).toBe('native');
    expect(registry.getBySource('mcp')).toHaveLength(1);
  });

  it('getNames returns all registered names', () => {
    registry.register(makeHandler('a'));
    registry.register(makeHandler('b'));
    expect(registry.getNames()).toEqual(['a', 'b']);
  });

  it('clear removes all tools', () => {
    registry.register(makeHandler('x'));
    registry.register(makeHandler('y'));
    registry.clear();
    expect(registry.size).toBe(0);
  });
});
