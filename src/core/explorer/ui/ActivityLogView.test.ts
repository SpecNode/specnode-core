import { describe, it, expect } from 'vitest';
import { formatRelativeTime, TYPE_COLORS, TYPE_ICONS } from './ActivityLogView.js';

describe('formatRelativeTime', () => {
  it('formats seconds', () => {
    expect(formatRelativeTime(Date.now() - 30_000)).toBe('30s ago');
  });

  it('formats minutes', () => {
    expect(formatRelativeTime(Date.now() - 5 * 60_000)).toBe('5m ago');
  });

  it('formats hours', () => {
    expect(formatRelativeTime(Date.now() - 3 * 3600_000)).toBe('3h ago');
  });

  it('formats days', () => {
    expect(formatRelativeTime(Date.now() - 2 * 86400_000)).toBe('2d ago');
  });

  it('handles zero diff', () => {
    expect(formatRelativeTime(Date.now())).toBe('0s ago');
  });
});

describe('TYPE_COLORS', () => {
  it('has colors for all types', () => {
    expect(TYPE_COLORS.discuss).toBe('cyan');
    expect(TYPE_COLORS.plan).toBe('blue');
    expect(TYPE_COLORS.execute).toBe('green');
    expect(TYPE_COLORS.verify).toBe('yellow');
    expect(TYPE_COLORS.ship).toBe('magenta');
  });
});

describe('TYPE_ICONS', () => {
  it('has icons for all types', () => {
    expect(TYPE_ICONS.discuss).toBe('[D]');
    expect(TYPE_ICONS.plan).toBe('[P]');
    expect(TYPE_ICONS.execute).toBe('[E]');
    expect(TYPE_ICONS.verify).toBe('[V]');
    expect(TYPE_ICONS.ship).toBe('[S]');
  });
});
