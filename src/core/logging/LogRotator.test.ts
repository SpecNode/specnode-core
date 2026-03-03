import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, readFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { LogRotator } from './LogRotator.js';

describe('LogRotator', () => {
  let logDir: string;

  beforeEach(() => {
    logDir = join(tmpdir(), `specnode-log-test-${randomUUID()}`);
    mkdirSync(logDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(logDir, { recursive: true, force: true });
  });

  it('creates log directory if missing', () => {
    const dir = join(logDir, 'nested', 'dir');
    const rotator = new LogRotator({ logDir: dir });
    expect(existsSync(dir)).toBe(true);
    rotator.close();
  });

  it('writes log entries to file', () => {
    const rotator = new LogRotator({ logDir });
    rotator.info('test message');
    rotator.close();

    const content = readFileSync(join(logDir, 'app.log'), 'utf8');
    expect(content).toContain('[INFO]');
    expect(content).toContain('test message');
  });

  it('writes all log levels', () => {
    const rotator = new LogRotator({ logDir });
    rotator.debug('d');
    rotator.info('i');
    rotator.warn('w');
    rotator.error('e');
    rotator.close();

    const content = readFileSync(join(logDir, 'app.log'), 'utf8');
    expect(content).toContain('[DEBUG]');
    expect(content).toContain('[INFO]');
    expect(content).toContain('[WARN]');
    expect(content).toContain('[ERROR]');
  });

  it('includes metadata in log entry', () => {
    const rotator = new LogRotator({ logDir });
    rotator.info('with meta', { key: 'value' });
    rotator.close();

    const content = readFileSync(join(logDir, 'app.log'), 'utf8');
    expect(content).toContain('"key":"value"');
  });

  it('redacts secrets before writing', () => {
    const rotator = new LogRotator({ logDir });
    rotator.info('API key: sk-abc123def456ghi789jkl012mno');
    rotator.info('Auth: Bearer eyJtoken123.payload');
    rotator.close();

    const content = readFileSync(join(logDir, 'app.log'), 'utf8');
    expect(content).toContain('sk-***');
    expect(content).toContain('Bearer ***');
    expect(content).not.toContain('abc123def456');
    expect(content).not.toContain('eyJtoken123');
  });

  it('rotates when file exceeds max size', () => {
    const rotator = new LogRotator({ logDir, maxFileSize: 200 });
    // Write enough to trigger rotation
    for (let i = 0; i < 20; i++) {
      rotator.info(`message line number ${i} with some padding to fill space quickly`);
    }
    rotator.close();

    // app.1.log should exist from rotation
    expect(existsSync(join(logDir, 'app.1.log'))).toBe(true);
  });

  it('respects maxFiles limit', () => {
    const rotator = new LogRotator({ logDir, maxFileSize: 100, maxFiles: 3 });
    for (let i = 0; i < 50; i++) {
      rotator.info(`fill message ${i} with padding to trigger multiple rotations`);
    }
    rotator.close();

    // Files beyond maxFiles should not exist
    expect(existsSync(join(logDir, 'app.4.log'))).toBe(false);
  });

  it('uses custom filename', () => {
    const rotator = new LogRotator({ logDir, filename: 'custom.log' });
    rotator.info('test');
    rotator.close();

    expect(existsSync(join(logDir, 'custom.log'))).toBe(true);
  });

  it('getLogPath returns correct path', () => {
    const rotator = new LogRotator({ logDir, filename: 'test.log' });
    expect(rotator.getLogPath()).toBe(join(logDir, 'test.log'));
    rotator.close();
  });

  it('getCurrentSize tracks written bytes', () => {
    const rotator = new LogRotator({ logDir });
    expect(rotator.getCurrentSize()).toBe(0);
    rotator.info('some data');
    expect(rotator.getCurrentSize()).toBeGreaterThan(0);
    rotator.close();
  });
});
