import { describe, it, expect, afterEach } from 'vitest';
import { TierManager } from './TierManager.js';

describe('TierManager', () => {
  const originalEnv = process.env.SPECNODE_TIER;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.SPECNODE_TIER;
    } else {
      process.env.SPECNODE_TIER = originalEnv;
    }
  });

  it('defaults to enterprise when SPECNODE_TIER is unset', () => {
    delete process.env.SPECNODE_TIER;
    const tm = new TierManager();
    expect(tm.getCurrentTier()).toBe('enterprise');
  });

  it('reads SPECNODE_TIER env var', () => {
    process.env.SPECNODE_TIER = 'pro';
    const tm = new TierManager();
    expect(tm.getCurrentTier()).toBe('pro');
  });

  it('is case-insensitive for env var', () => {
    process.env.SPECNODE_TIER = 'BUSINESS';
    const tm = new TierManager();
    expect(tm.getCurrentTier()).toBe('business');
  });

  it('defaults to enterprise for invalid env value', () => {
    process.env.SPECNODE_TIER = 'invalid';
    const tm = new TierManager();
    expect(tm.getCurrentTier()).toBe('enterprise');
  });

  it('allows module when current tier >= required tier', () => {
    process.env.SPECNODE_TIER = 'enterprise';
    const tm = new TierManager();
    expect(tm.isModuleAllowed('free')).toBe(true);
    expect(tm.isModuleAllowed('pro')).toBe(true);
    expect(tm.isModuleAllowed('business')).toBe(true);
    expect(tm.isModuleAllowed('enterprise')).toBe(true);
  });

  it('restricts module when current tier < required tier', () => {
    process.env.SPECNODE_TIER = 'free';
    const tm = new TierManager();
    expect(tm.isModuleAllowed('free')).toBe(true);
    expect(tm.isModuleAllowed('pro')).toBe(false);
    expect(tm.isModuleAllowed('business')).toBe(false);
    expect(tm.isModuleAllowed('enterprise')).toBe(false);
  });

  it('business tier allows free, pro, and business modules', () => {
    process.env.SPECNODE_TIER = 'business';
    const tm = new TierManager();
    expect(tm.isModuleAllowed('free')).toBe(true);
    expect(tm.isModuleAllowed('pro')).toBe(true);
    expect(tm.isModuleAllowed('business')).toBe(true);
    expect(tm.isModuleAllowed('enterprise')).toBe(false);
  });
});
