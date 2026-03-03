import { describe, it, expect } from 'vitest';
import { formatDuration, formatTokens } from './AgentDashboardView.js';

describe('formatDuration', () => {
  it('returns -- for null', () => {
    expect(formatDuration(null)).toBe('--');
  });

  it('formats milliseconds', () => {
    expect(formatDuration(500)).toBe('500ms');
  });

  it('formats seconds', () => {
    expect(formatDuration(2500)).toBe('2.5s');
  });

  it('formats minutes', () => {
    expect(formatDuration(90_000)).toBe('1.5m');
  });

  it('edge case: exactly 1000ms', () => {
    expect(formatDuration(1000)).toBe('1.0s');
  });

  it('edge case: exactly 60000ms', () => {
    expect(formatDuration(60_000)).toBe('1.0m');
  });
});

describe('formatTokens', () => {
  it('returns -- for null', () => {
    expect(formatTokens(null)).toBe('--');
  });

  it('formats small numbers', () => {
    expect(formatTokens(500)).toBe('500');
  });

  it('formats thousands', () => {
    expect(formatTokens(1500)).toBe('1.5k');
  });

  it('formats exact thousands', () => {
    expect(formatTokens(2000)).toBe('2.0k');
  });

  it('edge case: exactly 1000', () => {
    expect(formatTokens(1000)).toBe('1.0k');
  });

  it('edge case: 0', () => {
    expect(formatTokens(0)).toBe('0');
  });
});
