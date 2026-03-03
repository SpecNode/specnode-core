import { describe, it, expect, beforeEach } from 'vitest';
import { TokenMonitor } from './TokenMonitor.js';

describe('TokenMonitor', () => {
  let monitor: TokenMonitor;

  beforeEach(() => {
    monitor = new TokenMonitor({ maxTokens: 10000, warningThreshold: 0.7, criticalThreshold: 0.85 });
  });

  it('tracks cumulative tokens', () => {
    monitor.addTokens(100);
    monitor.addTokens(200);
    expect(monitor.getTokens()).toBe(300);
  });

  it('computes ratio', () => {
    monitor.addTokens(5000);
    expect(monitor.getRatio()).toBe(0.5);
  });

  it('emits threshold:warning at 70%', () => {
    const events: any[] = [];
    monitor.on('threshold:warning', (e) => events.push(e));
    monitor.addTokens(7000);
    expect(events).toHaveLength(1);
    expect(events[0].ratio).toBe(0.7);
  });

  it('emits threshold:critical at 85%', () => {
    const events: any[] = [];
    monitor.on('threshold:critical', (e) => events.push(e));
    monitor.addTokens(8500);
    expect(events).toHaveLength(1);
  });

  it('emits each threshold only once', () => {
    let warnings = 0;
    monitor.on('threshold:warning', () => warnings++);
    monitor.addTokens(7000);
    monitor.addTokens(500);
    expect(warnings).toBe(1);
  });

  it('isWarning and isCritical reflect state', () => {
    expect(monitor.isWarning()).toBe(false);
    monitor.addTokens(7000);
    expect(monitor.isWarning()).toBe(true);
    expect(monitor.isCritical()).toBe(false);
    monitor.addTokens(1500);
    expect(monitor.isCritical()).toBe(true);
  });

  it('reset clears state', () => {
    monitor.addTokens(9000);
    monitor.reset();
    expect(monitor.getTokens()).toBe(0);
    expect(monitor.isWarning()).toBe(false);

    const events: any[] = [];
    monitor.on('threshold:warning', (e) => events.push(e));
    monitor.addTokens(7000);
    expect(events).toHaveLength(1);
  });
});
