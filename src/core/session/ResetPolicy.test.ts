import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ResetPolicy } from './ResetPolicy.js';

describe('ResetPolicy', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('disabled policy does not start', () => {
    const p = new ResetPolicy({ enabled: false, trigger: 'manual' });
    const events: any[] = [];
    p.on('reset', (e) => events.push(e));
    p.start('sess-1');
    p.triggerManual('sess-1');
    expect(events).toHaveLength(1); // manual always works
  });

  it('triggerManual emits reset event', () => {
    const p = new ResetPolicy({ enabled: true, trigger: 'manual' });
    const events: any[] = [];
    p.on('reset', (e) => events.push(e));
    p.triggerManual('sess-1');
    expect(events).toHaveLength(1);
    expect(events[0].trigger).toBe('manual');
    expect(events[0].sessionId).toBe('sess-1');
  });

  it('checkTokenLimit triggers at threshold', () => {
    const p = new ResetPolicy({ enabled: true, trigger: 'token_limit', tokenLimit: 1000 });
    const events: any[] = [];
    p.on('reset', (e) => events.push(e));
    expect(p.checkTokenLimit(500, 'sess-1')).toBe(false);
    expect(p.checkTokenLimit(1000, 'sess-1')).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0].trigger).toBe('token_limit');
  });

  it('checkTokenLimit ignores when trigger is not token_limit', () => {
    const p = new ResetPolicy({ enabled: true, trigger: 'idle', tokenLimit: 1000 });
    expect(p.checkTokenLimit(2000, 'sess-1')).toBe(false);
  });

  it('isEnabled returns config state', () => {
    expect(new ResetPolicy({ enabled: true, trigger: 'manual' }).isEnabled()).toBe(true);
    expect(new ResetPolicy({ enabled: false, trigger: 'manual' }).isEnabled()).toBe(false);
  });

  it('getConfig returns copy', () => {
    const p = new ResetPolicy({ enabled: true, trigger: 'idle', idleTimeoutMinutes: 60 });
    const c = p.getConfig();
    expect(c.trigger).toBe('idle');
    expect(c.idleTimeoutMinutes).toBe(60);
  });

  it('flushBeforeReset is reflected in event', () => {
    const p = new ResetPolicy({ enabled: true, trigger: 'manual', flushBeforeReset: true });
    const events: any[] = [];
    p.on('reset', (e) => events.push(e));
    p.triggerManual('sess-1');
    expect(events[0].flushed).toBe(true);
  });

  it('stop clears timers', () => {
    vi.useFakeTimers();
    const p = new ResetPolicy({ enabled: true, trigger: 'idle', idleTimeoutMinutes: 1 });
    p.start('sess-1');
    p.stop();
    const events: any[] = [];
    p.on('reset', (e) => events.push(e));
    vi.advanceTimersByTime(120_000);
    expect(events).toHaveLength(0);
    vi.useRealTimers();
  });
});
