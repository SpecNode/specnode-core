import { describe, it, expect } from 'vitest';
import { TrajectoryRecorder } from './TrajectoryRecorder.js';

describe('TrajectoryRecorder', () => {
  it('records turns', () => {
    const r = new TrajectoryRecorder('s1');
    r.record({ role: 'user', content: 'hello', timestamp: new Date().toISOString() });
    expect(r.size).toBe(1);
    expect(r.getTurns()[0].content).toBe('hello');
  });

  it('skips when paused', () => {
    const r = new TrajectoryRecorder('s1');
    r.pause();
    r.record({ role: 'user', content: 'x', timestamp: new Date().toISOString() });
    expect(r.size).toBe(0);
    r.resume();
    r.record({ role: 'user', content: 'y', timestamp: new Date().toISOString() });
    expect(r.size).toBe(1);
  });

  it('clear removes all turns', () => {
    const r = new TrajectoryRecorder('s1');
    r.record({ role: 'user', content: 'a', timestamp: new Date().toISOString() });
    r.clear();
    expect(r.size).toBe(0);
  });

  it('disabled recorder skips all', () => {
    const r = new TrajectoryRecorder('s1', false);
    r.record({ role: 'user', content: 'a', timestamp: new Date().toISOString() });
    expect(r.size).toBe(0);
  });

  it('getTurns returns copy', () => {
    const r = new TrajectoryRecorder('s1');
    r.record({ role: 'user', content: 'a', timestamp: new Date().toISOString() });
    const copy = r.getTurns();
    copy.push({ role: 'user', content: 'b', timestamp: new Date().toISOString() });
    expect(r.size).toBe(1);
  });
});
