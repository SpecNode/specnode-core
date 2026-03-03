import { describe, it, expect, vi } from 'vitest';
import { InterruptController } from './InterruptController.js';

describe('InterruptController', () => {
  // -----------------------------------------------------------------------
  // Basic interrupt
  // -----------------------------------------------------------------------

  it('starts in non-interrupted state', () => {
    const ctrl = new InterruptController();
    expect(ctrl.interrupted).toBe(false);
    expect(ctrl.lastInterrupt).toBeUndefined();
    expect(ctrl.getHistory()).toHaveLength(0);
  });

  it('interrupt sets aborted state', () => {
    const ctrl = new InterruptController();
    ctrl.interrupt('user', 'User cancelled');
    expect(ctrl.interrupted).toBe(true);
    expect(ctrl.signal.aborted).toBe(true);
  });

  it('records interrupt event in history', () => {
    const ctrl = new InterruptController();
    ctrl.interrupt('timeout', 'Exceeded 30s');
    const last = ctrl.lastInterrupt;
    expect(last).toBeDefined();
    expect(last!.reason).toBe('timeout');
    expect(last!.message).toBe('Exceeded 30s');
    expect(last!.timestamp).toBeTruthy();
  });

  it('second interrupt is no-op', () => {
    const ctrl = new InterruptController();
    ctrl.interrupt('user', 'first');
    ctrl.interrupt('timeout', 'second');
    expect(ctrl.getHistory()).toHaveLength(1);
    expect(ctrl.lastInterrupt!.reason).toBe('user');
  });

  it('emits interrupt event', () => {
    const ctrl = new InterruptController();
    const handler = vi.fn();
    ctrl.on('interrupt', handler);
    ctrl.interrupt('budget', 'Over budget');
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'budget', message: 'Over budget' })
    );
  });

  // -----------------------------------------------------------------------
  // Redirect
  // -----------------------------------------------------------------------

  it('redirect sets reason and target', () => {
    const ctrl = new InterruptController();
    ctrl.redirect({ type: 'node', targetId: 'node-42' }, 'Switching to fallback');
    expect(ctrl.lastInterrupt!.reason).toBe('redirect');
    expect(ctrl.lastInterrupt!.redirectTarget).toEqual({
      type: 'node',
      targetId: 'node-42',
    });
  });

  it('redirect with abort type has no targetId', () => {
    const ctrl = new InterruptController();
    ctrl.redirect({ type: 'abort' }, 'Fatal error');
    expect(ctrl.lastInterrupt!.redirectTarget!.type).toBe('abort');
    expect(ctrl.lastInterrupt!.redirectTarget!.targetId).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // Child controllers
  // -----------------------------------------------------------------------

  it('child inherits parent interrupt', () => {
    const parent = new InterruptController();
    const child = parent.createChild();
    expect(child.interrupted).toBe(false);

    parent.interrupt('user', 'Parent cancelled');
    expect(child.interrupted).toBe(true);
    expect(child.lastInterrupt!.message).toContain('[cascaded]');
  });

  it('child created after parent interrupt is immediately interrupted', () => {
    const parent = new InterruptController();
    parent.interrupt('policy', 'Blocked');
    const child = parent.createChild();
    expect(child.interrupted).toBe(true);
  });

  it('detached child does not receive parent interrupt', () => {
    const parent = new InterruptController();
    const child = parent.createChild();
    child.detach();
    parent.interrupt('user', 'Parent cancelled');
    expect(child.interrupted).toBe(false);
  });

  it('grandchild cascades from parent through child', () => {
    const root = new InterruptController();
    const child = root.createChild();
    const grandchild = child.createChild();

    root.interrupt('timeout', 'Root timeout');
    expect(child.interrupted).toBe(true);
    expect(grandchild.interrupted).toBe(true);
  });

  // -----------------------------------------------------------------------
  // Reset
  // -----------------------------------------------------------------------

  it('reset creates fresh abort controller', () => {
    const ctrl = new InterruptController();
    ctrl.interrupt('user', 'first');
    expect(ctrl.interrupted).toBe(true);

    ctrl.reset();
    expect(ctrl.interrupted).toBe(false);
    expect(ctrl.signal.aborted).toBe(false);
    // History is preserved
    expect(ctrl.getHistory()).toHaveLength(1);
  });

  it('reset detaches all children', () => {
    const parent = new InterruptController();
    const child = parent.createChild();
    parent.reset();
    parent.interrupt('user', 'After reset');
    // Child should NOT be interrupted since it was detached on reset
    expect(child.interrupted).toBe(false);
  });

  // -----------------------------------------------------------------------
  // onInterrupt / wrap
  // -----------------------------------------------------------------------

  it('onInterrupt rejects when already interrupted', async () => {
    const ctrl = new InterruptController();
    ctrl.interrupt('user', 'Already done');
    await expect(ctrl.onInterrupt()).rejects.toThrow('Already done');
  });

  it('onInterrupt rejects when interrupted later', async () => {
    const ctrl = new InterruptController();
    const promise = ctrl.onInterrupt();
    setTimeout(() => ctrl.interrupt('user', 'Late cancel'), 10);
    await expect(promise).rejects.toThrow('Late cancel');
  });

  it('wrap rejects if already interrupted', async () => {
    const ctrl = new InterruptController();
    ctrl.interrupt('user', 'Pre-cancelled');
    await expect(ctrl.wrap(async () => 'value')).rejects.toThrow('Pre-cancelled');
  });

  it('wrap returns value if not interrupted', async () => {
    const ctrl = new InterruptController();
    const result = await ctrl.wrap(async () => 42);
    expect(result).toBe(42);
  });

  it('wrap passes signal to the function', async () => {
    const ctrl = new InterruptController();
    let receivedSignal: AbortSignal | undefined;
    await ctrl.wrap(async (signal) => {
      receivedSignal = signal;
    });
    expect(receivedSignal).toBe(ctrl.signal);
  });

  // -----------------------------------------------------------------------
  // History limits
  // -----------------------------------------------------------------------

  it('respects maxHistory limit', () => {
    const ctrl = new InterruptController({ maxHistory: 2 });
    // Manually push events (bypassing abort single-use) to test trimming
    (ctrl as any).history.push({ reason: 'user', message: 'a', timestamp: '' });
    (ctrl as any).history.push({ reason: 'user', message: 'b', timestamp: '' });
    (ctrl as any).history.push({ reason: 'user', message: 'c', timestamp: '' });
    // Now interrupt — it won't add because already aborted? No, first interrupt.
    // Actually history is manually loaded. Check length.
    expect(ctrl.getHistory().length).toBe(3);
    // Proper test: use interrupt which trims
    const ctrl2 = new InterruptController({ maxHistory: 2 });
    // Bypass the aborted check by resetting between
    ctrl2.interrupt('user', 'first');
    ctrl2.reset();
    ctrl2.interrupt('timeout', 'second');
    ctrl2.reset();
    ctrl2.interrupt('budget', 'third');
    expect(ctrl2.getHistory()).toHaveLength(2);
    expect(ctrl2.getHistory()[0].reason).toBe('timeout');
    expect(ctrl2.getHistory()[1].reason).toBe('budget');
  });
});
