import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync, readFileSync, readdirSync } from 'fs';
import { TrajectoryExporter } from './TrajectoryExporter.js';
import type { TrajectoryTurn } from './types.js';

const TURNS: TrajectoryTurn[] = [
  { role: 'user', content: 'Hello with sk-abc123def456ghi789jkl012mno', timestamp: '2025-01-01T00:00:00Z' },
  { role: 'assistant', content: 'Hi there', timestamp: '2025-01-01T00:00:01Z' },
];

describe('TrajectoryExporter', () => {
  let dir: string;

  beforeEach(() => {
    dir = join(tmpdir(), `specnode-traj-${randomUUID()}`);
    mkdirSync(dir, { recursive: true });
  });

  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('exports JSONL format with secrets redacted', () => {
    const exporter = new TrajectoryExporter();
    const path = exporter.export(TURNS, 'jsonl', dir, 'sess-123');
    const content = readFileSync(path, 'utf8');
    expect(content).toContain('sk-***');
    expect(content).not.toContain('abc123def456');
    expect(content.split('\n').filter(l => l.trim()).length).toBe(2);
  });

  it('exports ShareGPT format', () => {
    const exporter = new TrajectoryExporter();
    const path = exporter.export(TURNS, 'sharegpt', dir, 'sess-123');
    const data = JSON.parse(readFileSync(path, 'utf8'));
    expect(data.conversations).toBeDefined();
  });

  it('exports OpenAI format', () => {
    const exporter = new TrajectoryExporter();
    const path = exporter.export(TURNS, 'openai', dir, 'sess-123');
    const data = JSON.parse(readFileSync(path, 'utf8'));
    expect(data.messages).toHaveLength(2);
  });

  it('creates output dir if missing', () => {
    const exporter = new TrajectoryExporter();
    const nested = join(dir, 'nested', 'out');
    exporter.export(TURNS, 'jsonl', nested, 'sess');
    expect(readdirSync(nested).length).toBe(1);
  });
});
