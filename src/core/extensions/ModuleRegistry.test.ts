import { describe, it, expect, beforeEach } from 'vitest';
import { ModuleRegistry } from './ModuleRegistry.js';
import type { ModuleInfo } from './types.js';

const mockModule: ModuleInfo = {
  name: 'test-module',
  displayName: 'Test Module',
  version: '1.0.0',
  tier: 'business',
  status: 'loaded',
  registeredCommands: 2,
  registeredSkills: 3,
  registeredAgents: 1,
};

describe('ModuleRegistry', () => {
  beforeEach(() => {
    ModuleRegistry.resetInstance();
  });

  it('returns singleton instance', () => {
    const a = ModuleRegistry.getInstance();
    const b = ModuleRegistry.getInstance();
    expect(a).toBe(b);
  });

  it('resets singleton on resetInstance()', () => {
    const a = ModuleRegistry.getInstance();
    ModuleRegistry.resetInstance();
    const b = ModuleRegistry.getInstance();
    expect(a).not.toBe(b);
  });

  it('registers and retrieves modules', () => {
    const reg = ModuleRegistry.getInstance();
    reg.register(mockModule);
    const modules = reg.getModules();
    expect(modules).toHaveLength(1);
    expect(modules[0].name).toBe('test-module');
  });

  it('getModules returns empty array when no modules registered', () => {
    const reg = ModuleRegistry.getInstance();
    expect(reg.getModules()).toEqual([]);
  });

  it('getModules returns shallow copies', () => {
    const reg = ModuleRegistry.getInstance();
    reg.register(mockModule);
    const modules = reg.getModules();
    modules[0].name = 'mutated';
    expect(reg.getModules()[0].name).toBe('test-module');
  });

  it('hasModule returns true for loaded modules', () => {
    const reg = ModuleRegistry.getInstance();
    reg.register(mockModule);
    expect(reg.hasModule('test-module')).toBe(true);
  });

  it('hasModule returns false for unknown modules', () => {
    const reg = ModuleRegistry.getInstance();
    expect(reg.hasModule('nonexistent')).toBe(false);
  });

  it('hasModule returns false for errored modules', () => {
    const reg = ModuleRegistry.getInstance();
    reg.register({ ...mockModule, status: 'error', error: 'Failed' });
    expect(reg.hasModule('test-module')).toBe(false);
  });

  it('getModulesByTier filters correctly', () => {
    const reg = ModuleRegistry.getInstance();
    reg.register(mockModule);
    reg.register({ ...mockModule, name: 'free-mod', tier: 'free' });
    expect(reg.getModulesByTier('business')).toHaveLength(1);
    expect(reg.getModulesByTier('free')).toHaveLength(1);
    expect(reg.getModulesByTier('pro')).toHaveLength(0);
  });

  it('getModule returns copy of single module', () => {
    const reg = ModuleRegistry.getInstance();
    reg.register(mockModule);
    const mod = reg.getModule('test-module');
    expect(mod?.name).toBe('test-module');
    if (mod) {
      mod.name = 'mutated';
      expect(reg.getModule('test-module')?.name).toBe('test-module');
    }
  });

  it('getModule returns undefined for unknown module', () => {
    const reg = ModuleRegistry.getInstance();
    expect(reg.getModule('nonexistent')).toBeUndefined();
  });
});
