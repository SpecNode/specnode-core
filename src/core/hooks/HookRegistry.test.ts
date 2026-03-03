import { describe, it, expect, beforeEach, vi } from 'vitest';
import { HookRegistry } from './HookRegistry.js';

describe('HookRegistry', () => {
  let registry: HookRegistry;

  beforeEach(() => {
    registry = new HookRegistry();
  });

  it('registers and retrieves hooks', () => {
    registry.register({ event: 'wave:start', name: 'log-start', handler: async () => {} });
    expect(registry.getHooks('wave:start')).toHaveLength(1);
    expect(registry.getHooks('wave:start')[0].name).toBe('log-start');
  });

  it('executes hooks in priority order', async () => {
    const order: number[] = [];
    registry.register({ event: 'test', name: 'low', priority: 200, handler: async () => { order.push(200); } });
    registry.register({ event: 'test', name: 'high', priority: 10, handler: async () => { order.push(10); } });
    registry.register({ event: 'test', name: 'mid', priority: 100, handler: async () => { order.push(100); } });

    await registry.emit('test');
    expect(order).toEqual([10, 100, 200]);
  });

  it('default priority is 100', () => {
    registry.register({ event: 'test', name: 'default', handler: async () => {} });
    expect(registry.getHooks('test')[0].priority).toBe(100);
  });

  it('wildcard matching: wave:* matches wave:start', async () => {
    const called: string[] = [];
    registry.register({ event: 'wave:*', name: 'wave-all', handler: async (p) => { called.push(p.event as string); } });

    await registry.emit('wave:start', { event: 'wave:start' });
    await registry.emit('wave:complete', { event: 'wave:complete' });
    await registry.emit('task:start', { event: 'task:start' });

    expect(called).toEqual(['wave:start', 'wave:complete']);
  });

  it('wildcard * matches everything', async () => {
    const count = { n: 0 };
    registry.register({ event: '*', name: 'catch-all', handler: async () => { count.n++; } });

    await registry.emit('anything');
    await registry.emit('something:else');
    expect(count.n).toBe(2);
  });

  it('passes payload to hooks', async () => {
    let received: Record<string, unknown> = {};
    registry.register({ event: 'data', name: 'capture', handler: async (p) => { received = p; } });

    await registry.emit('data', { key: 'value', count: 42 });
    expect(received).toEqual({ key: 'value', count: 42 });
  });

  it('continues execution when a hook throws', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const called: string[] = [];

    registry.register({ event: 'test', name: 'fail', priority: 1, handler: async () => { throw new Error('oops'); } });
    registry.register({ event: 'test', name: 'pass', priority: 2, handler: async () => { called.push('pass'); } });

    await registry.emit('test');
    expect(called).toEqual(['pass']);
    expect(stderr).toHaveBeenCalled();
    stderr.mockRestore();
  });

  it('remove removes hook by name', () => {
    registry.register({ event: 'test', name: 'removable', handler: async () => {} });
    registry.register({ event: 'test', name: 'keeper', handler: async () => {} });

    expect(registry.remove('removable')).toBe(true);
    expect(registry.getHooks('test')).toHaveLength(1);
    expect(registry.getHooks('test')[0].name).toBe('keeper');
  });

  it('remove returns false for missing hook', () => {
    expect(registry.remove('nonexistent')).toBe(false);
  });

  it('registerAll registers multiple hooks', () => {
    registry.registerAll([
      { event: 'a', name: 'h1', handler: async () => {} },
      { event: 'b', name: 'h2', handler: async () => {} },
    ], 'test-source');

    expect(registry.size).toBe(2);
    expect(registry.getAll()[0].source).toBe('test-source');
  });

  it('getRegisteredEvents returns unique event patterns', () => {
    registry.register({ event: 'wave:start', name: 'h1', handler: async () => {} });
    registry.register({ event: 'wave:complete', name: 'h2', handler: async () => {} });
    registry.register({ event: 'wave:start', name: 'h3', handler: async () => {} });

    const events = registry.getRegisteredEvents();
    expect(events).toHaveLength(2);
    expect(events).toContain('wave:start');
    expect(events).toContain('wave:complete');
  });

  it('clear removes all hooks', () => {
    registry.register({ event: 'a', name: 'x', handler: async () => {} });
    registry.register({ event: 'b', name: 'y', handler: async () => {} });
    registry.clear();
    expect(registry.size).toBe(0);
  });

  it('size counts total hooks across events', () => {
    registry.register({ event: 'a', name: 'h1', handler: async () => {} });
    registry.register({ event: 'b', name: 'h2', handler: async () => {} });
    registry.register({ event: 'a', name: 'h3', handler: async () => {} });
    expect(registry.size).toBe(3);
  });
});
