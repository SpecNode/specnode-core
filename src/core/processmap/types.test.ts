import { describe, it, expect } from 'vitest';
import {
  slugifyMapName,
  PROCESS_MAP_NAME_REGEX,
  PROCESS_MAP_SCHEMA_VERSION,
  PROCESS_MAP_DIR,
} from './types.js';

describe('slugifyMapName', () => {
  it('converts spaces to hyphens', () => {
    expect(slugifyMapName('my process map')).toBe('my-process-map');
  });

  it('lowercases input', () => {
    expect(slugifyMapName('MyProcess')).toBe('myprocess');
  });

  it('removes special characters', () => {
    expect(slugifyMapName('my@process!map')).toBe('myprocessmap');
  });

  it('collapses multiple hyphens', () => {
    expect(slugifyMapName('my--process---map')).toBe('my-process-map');
  });

  it('trims leading/trailing hyphens', () => {
    expect(slugifyMapName('-my-process-')).toBe('my-process');
  });

  it('truncates to 60 chars', () => {
    const long = 'a'.repeat(70);
    expect(slugifyMapName(long).length).toBeLessThanOrEqual(60);
  });
});

describe('PROCESS_MAP_NAME_REGEX', () => {
  it('matches valid names', () => {
    expect(PROCESS_MAP_NAME_REGEX.test('my-api')).toBe(true);
    expect(PROCESS_MAP_NAME_REGEX.test('ab')).toBe(true);
    expect(PROCESS_MAP_NAME_REGEX.test('test-process-map')).toBe(true);
  });

  it('rejects invalid names', () => {
    expect(PROCESS_MAP_NAME_REGEX.test('a')).toBe(false);
    expect(PROCESS_MAP_NAME_REGEX.test('-my-api')).toBe(false);
    expect(PROCESS_MAP_NAME_REGEX.test('MY-API')).toBe(false);
  });
});

describe('constants', () => {
  it('has schema version 1', () => {
    expect(PROCESS_MAP_SCHEMA_VERSION).toBe(1);
  });

  it('has correct process map dir', () => {
    expect(PROCESS_MAP_DIR).toBe('.specnode/process-maps');
  });
});
