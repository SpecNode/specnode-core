import { describe, it, expect } from 'vitest';
import { CronParser } from './CronParser.js';

describe('CronParser', () => {
  const parser = new CronParser();

  describe('parse', () => {
    it('parses wildcard fields', () => {
      const p = parser.parse('* * * * *');
      expect(p.minutes).toHaveLength(60);
      expect(p.hours).toHaveLength(24);
      expect(p.daysOfMonth).toHaveLength(31);
      expect(p.months).toHaveLength(12);
      expect(p.daysOfWeek).toHaveLength(7);
    });

    it('parses specific values', () => {
      const p = parser.parse('30 14 1 6 3');
      expect(p.minutes).toEqual([30]);
      expect(p.hours).toEqual([14]);
      expect(p.daysOfMonth).toEqual([1]);
      expect(p.months).toEqual([6]);
      expect(p.daysOfWeek).toEqual([3]);
    });

    it('parses ranges', () => {
      const p = parser.parse('0-5 * * * *');
      expect(p.minutes).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it('parses steps', () => {
      const p = parser.parse('*/15 * * * *');
      expect(p.minutes).toEqual([0, 15, 30, 45]);
    });

    it('parses comma-separated values', () => {
      const p = parser.parse('0,15,30,45 * * * *');
      expect(p.minutes).toEqual([0, 15, 30, 45]);
    });

    it('parses range with step', () => {
      const p = parser.parse('1-10/3 * * * *');
      expect(p.minutes).toEqual([1, 4, 7, 10]);
    });

    it('throws on invalid field count', () => {
      expect(() => parser.parse('* * *')).toThrow('expected 5 fields');
    });

    it('throws on out-of-range value', () => {
      expect(() => parser.parse('60 * * * *')).toThrow('out of range');
    });
  });

  describe('shorthands', () => {
    it('@hourly', () => {
      const p = parser.parse('@hourly');
      expect(p.minutes).toEqual([0]);
      expect(p.hours).toHaveLength(24);
    });

    it('@daily', () => {
      const p = parser.parse('@daily');
      expect(p.minutes).toEqual([0]);
      expect(p.hours).toEqual([0]);
    });

    it('@weekly', () => {
      const p = parser.parse('@weekly');
      expect(p.daysOfWeek).toEqual([0]);
    });

    it('@monthly', () => {
      const p = parser.parse('@monthly');
      expect(p.daysOfMonth).toEqual([1]);
    });

    it('@yearly', () => {
      const p = parser.parse('@yearly');
      expect(p.months).toEqual([1]);
      expect(p.daysOfMonth).toEqual([1]);
    });
  });

  describe('matches', () => {
    it('matches exact time', () => {
      const date = new Date('2025-06-15T14:30:00');
      expect(parser.matches('30 14 * * *', date)).toBe(true);
      expect(parser.matches('0 14 * * *', date)).toBe(false);
    });

    it('matches day of week', () => {
      // June 15, 2025 is a Sunday (0)
      const date = new Date('2025-06-15T00:00:00');
      expect(parser.matches('0 0 * * 0', date)).toBe(true);
      expect(parser.matches('0 0 * * 1', date)).toBe(false);
    });
  });

  describe('getNextRun', () => {
    it('finds next matching minute', () => {
      const after = new Date('2025-06-15T14:28:00');
      const next = parser.getNextRun('30 14 * * *', after);
      expect(next.getMinutes()).toBe(30);
      expect(next.getHours()).toBe(14);
    });

    it('handles @interval', () => {
      const after = new Date('2025-06-15T14:00:00');
      const next = parser.getNextRun('@interval:30m', after);
      expect(next.getTime() - after.getTime()).toBe(30 * 60 * 1000);
    });

    it('handles @once', () => {
      const next = parser.getNextRun('@once:2025-12-25T00:00:00Z', new Date());
      expect(next.toISOString()).toBe('2025-12-25T00:00:00.000Z');
    });
  });

  describe('interval parsing', () => {
    it('parses seconds', () => expect(parser.getIntervalMs('@interval:30s')).toBe(30_000));
    it('parses minutes', () => expect(parser.getIntervalMs('@interval:5m')).toBe(300_000));
    it('parses hours', () => expect(parser.getIntervalMs('@interval:2h')).toBe(7_200_000));
    it('parses days', () => expect(parser.getIntervalMs('@interval:1d')).toBe(86_400_000));
    it('throws on invalid', () => expect(() => parser.getIntervalMs('@interval:abc')).toThrow());
  });

  describe('type checks', () => {
    it('isInterval', () => {
      expect(parser.isInterval('@interval:30m')).toBe(true);
      expect(parser.isInterval('* * * * *')).toBe(false);
    });

    it('isOnce', () => {
      expect(parser.isOnce('@once:2025-01-01T00:00:00Z')).toBe(true);
      expect(parser.isOnce('0 0 * * *')).toBe(false);
    });
  });
});
