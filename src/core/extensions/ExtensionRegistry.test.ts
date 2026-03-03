import { describe, it, expect, beforeEach } from 'vitest';
import { resolve } from 'path';
import { ExtensionRegistry } from './ExtensionRegistry.js';

describe('ExtensionRegistry', () => {
  beforeEach(() => {
    ExtensionRegistry.resetInstance();
  });

  it('returns singleton instance', () => {
    const a = ExtensionRegistry.getInstance();
    const b = ExtensionRegistry.getInstance();
    expect(a).toBe(b);
  });

  it('resets singleton on resetInstance()', () => {
    const a = ExtensionRegistry.getInstance();
    ExtensionRegistry.resetInstance();
    const b = ExtensionRegistry.getInstance();
    expect(a).not.toBe(b);
  });

  it('registers and retrieves command paths', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerCommands({ commandsDir: '/path/to/commands' });
    expect(reg.getCommandPaths()).toEqual([resolve('/path/to/commands')]);
  });

  it('registers and retrieves skill paths', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerSkills({ skillsDir: '/path/to/skills' });
    expect(reg.getSkillPaths()).toEqual([resolve('/path/to/skills')]);
  });

  it('registers and retrieves agent paths', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerAgents({ agentsDir: '/path/to/agents' });
    expect(reg.getAgentPaths()).toEqual([resolve('/path/to/agents')]);
  });

  it('is idempotent — registering same path twice stores once', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerCommands({ commandsDir: '/same/path' });
    reg.registerCommands({ commandsDir: '/same/path' });
    expect(reg.getCommandPaths()).toEqual([resolve('/same/path')]);
  });

  it('supports multiple different paths', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerCommands({ commandsDir: '/path/a' });
    reg.registerCommands({ commandsDir: '/path/b' });
    expect(reg.getCommandPaths()).toHaveLength(2);
    expect(reg.getCommandPaths()).toContain(resolve('/path/a'));
    expect(reg.getCommandPaths()).toContain(resolve('/path/b'));
  });

  it('unregisters command paths', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerCommands({ commandsDir: '/path/to/remove' });
    reg.unregisterCommands('/path/to/remove');
    expect(reg.getCommandPaths()).toEqual([]);
  });

  it('unregisters skill paths', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerSkills({ skillsDir: '/path/to/remove' });
    reg.unregisterSkills('/path/to/remove');
    expect(reg.getSkillPaths()).toEqual([]);
  });

  it('unregisters agent paths', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerAgents({ agentsDir: '/path/to/remove' });
    reg.unregisterAgents('/path/to/remove');
    expect(reg.getAgentPaths()).toEqual([]);
  });

  it('getCommandPaths returns a copy, not internal reference', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerCommands({ commandsDir: '/original' });
    const paths = reg.getCommandPaths();
    paths.push('/mutated');
    expect(reg.getCommandPaths()).toEqual([resolve('/original')]);
  });

  // [H:38-5] Test that paths are normalized to absolute
  it('normalizes relative paths to absolute via resolve()', () => {
    const reg = ExtensionRegistry.getInstance();
    reg.registerCommands({ commandsDir: 'relative/path' });
    const paths = reg.getCommandPaths();
    expect(paths).toHaveLength(1);
    expect(paths[0]).toBe(resolve('relative/path'));
  });
});
