import { describe, it, expect } from 'vitest';
import { PromptCacheManager } from './PromptCacheManager.js';

describe('PromptCacheManager', () => {
  it('composes cache-aware prompt with breakpoints', () => {
    const mgr = new PromptCacheManager();
    const prompt = mgr.compose('You are a bot', 'Frozen memory', 'tool defs', 'user msg');
    expect(prompt.breakpoints).toHaveLength(4);
    expect(prompt.breakpoints[0].label).toBe('persona');
    expect(prompt.hash).toBeTruthy();
  });

  it('filters empty breakpoints', () => {
    const mgr = new PromptCacheManager();
    const prompt = mgr.compose('persona', '', '', 'messages');
    expect(prompt.breakpoints).toHaveLength(2);
  });

  it('isCacheHit returns true for same stable content', () => {
    const mgr = new PromptCacheManager();
    const p1 = mgr.compose('persona', 'memory', 'tools', 'msg1');
    const p2 = mgr.compose('persona', 'memory', 'tools', 'msg2');
    expect(mgr.isCacheHit(p1.hash)).toBe(true); // same stable prefix
    expect(p1.hash).toBe(p2.hash); // messages don't affect hash
  });

  it('isCacheHit returns false after persona change', () => {
    const mgr = new PromptCacheManager();
    const p1 = mgr.compose('persona-a', 'memory', 'tools', 'msg');
    const hash1 = p1.hash;
    mgr.compose('persona-b', 'memory', 'tools', 'msg');
    expect(mgr.isCacheHit(hash1)).toBe(false);
  });

  it('reset clears hash', () => {
    const mgr = new PromptCacheManager();
    mgr.compose('a', 'b', 'c', 'd');
    mgr.reset();
    expect(mgr.getLastHash()).toBeNull();
  });

  it('getLastHash tracks state', () => {
    const mgr = new PromptCacheManager();
    expect(mgr.getLastHash()).toBeNull();
    mgr.compose('a', 'b', 'c', 'd');
    expect(mgr.getLastHash()).toHaveLength(64);
  });
});
