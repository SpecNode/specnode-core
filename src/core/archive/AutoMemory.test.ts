import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  extractDecisions,
  extractLessons,
  appendDecisions,
  appendLessons,
  updateMilestoneSummary,
  extractPhaseMemory,
} from './AutoMemory.js';

describe('extractDecisions', () => {
  it('extracts decision bullet points from Key Decisions section', () => {
    const content = `## What Was Built
Some description.

## Key Decisions

- [27-01] RoadmapParser regex fix uses new pattern
- [27-02] DependencyGraph uses private constructor with static factory methods
- [27-03] Kahn's algorithm chosen over DFS-based toposort

## Verification Results
`;
    const decisions = extractDecisions(content);
    expect(decisions).toHaveLength(3);
    expect(decisions[0]).toContain('RoadmapParser');
    expect(decisions[2]).toContain("Kahn's algorithm");
  });

  it('returns empty array when no Key Decisions section', () => {
    const content = '## What Was Built\nSome stuff\n## Files Changed\nfile1.ts\n';
    expect(extractDecisions(content)).toHaveLength(0);
  });

  it('ignores non-bullet lines', () => {
    const content = `## Key Decisions

Some paragraph text.
- Actual decision one
Not a bullet
- Actual decision two

## Next Section
`;
    const decisions = extractDecisions(content);
    expect(decisions).toHaveLength(2);
  });
});

describe('extractLessons', () => {
  it('extracts lessons from Deviations section', () => {
    const content = `## Deviations

- DEVIATION: Fixed Goal field regex to match actual format
- DEVIATION: Added extra validation for edge cases

## Commits
`;
    const lessons = extractLessons(content);
    expect(lessons).toHaveLength(2);
    expect(lessons[0]).toContain('DEVIATION');
  });

  it('extracts from Lessons section', () => {
    const content = `## Lessons

- Always validate regex against real data
- Test edge cases early

## Other
`;
    const lessons = extractLessons(content);
    expect(lessons).toHaveLength(2);
  });

  it('returns empty for no matching sections', () => {
    expect(extractLessons('## Files Changed\n- file.ts\n')).toHaveLength(0);
  });
});

describe('appendDecisions', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `auto-memory-test-${Date.now()}`);
    mkdirSync(testDir, { recursive: true });
    writeFileSync(join(testDir, 'architecture.md'), '# Architecture\n\nExisting content.\n');
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('appends decisions to architecture.md', () => {
    const count = appendDecisions(testDir, 27, 'dep-graph', [
      '- [27-01] Use Kahn\'s algorithm',
      '- [27-02] Private constructors',
    ]);
    expect(count).toBe(2);

    const content = readFileSync(join(testDir, 'architecture.md'), 'utf-8');
    expect(content).toContain('Phase 27 Decisions');
    expect(content).toContain("Kahn's algorithm");
  });

  it('skips duplicate phase extraction', () => {
    appendDecisions(testDir, 27, 'dep-graph', ['- Decision 1']);
    const count = appendDecisions(testDir, 27, 'dep-graph', ['- Decision 2']);
    expect(count).toBe(0);
  });

  it('returns 0 for empty decisions', () => {
    expect(appendDecisions(testDir, 27, 'dep-graph', [])).toBe(0);
  });
});

describe('appendLessons', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `auto-memory-lessons-${Date.now()}`);
    mkdirSync(testDir, { recursive: true });
    writeFileSync(join(testDir, 'conventions.md'), '# Conventions\n\nExisting content.\n');
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('appends lessons to conventions.md', () => {
    const count = appendLessons(testDir, 27, 'dep-graph', [
      '- DEVIATION: Fixed regex pattern',
    ]);
    expect(count).toBe(1);

    const content = readFileSync(join(testDir, 'conventions.md'), 'utf-8');
    expect(content).toContain('Phase 27 Lessons');
    expect(content).toContain('regex pattern');
  });

  it('skips duplicate phase extraction', () => {
    appendLessons(testDir, 27, 'dep-graph', ['- Lesson 1']);
    const count = appendLessons(testDir, 27, 'dep-graph', ['- Lesson 2']);
    expect(count).toBe(0);
  });
});

describe('updateMilestoneSummary', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `auto-memory-ms-${Date.now()}`);
    mkdirSync(testDir, { recursive: true });
    writeFileSync(join(testDir, 'milestones.md'), '# Milestones\n\nExisting content.\n');
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('adds milestone table to milestones.md', () => {
    const result = updateMilestoneSummary(testDir, 'v2.3', [
      { phase: 27, slug: 'dep-graph', shipped_date: '2026-03-01' },
      { phase: 28, slug: 'wave-engine', shipped_date: '2026-03-01' },
    ]);
    expect(result).toBe(true);

    const content = readFileSync(join(testDir, 'milestones.md'), 'utf-8');
    expect(content).toContain('## v2.3');
    expect(content).toContain('dep-graph');
    expect(content).toContain('wave-engine');
  });

  it('skips duplicate milestone', () => {
    updateMilestoneSummary(testDir, 'v2.3', [{ phase: 27, slug: 'dep-graph', shipped_date: '2026-03-01' }]);
    const result = updateMilestoneSummary(testDir, 'v2.3', [{ phase: 28, slug: 'wave-engine', shipped_date: null }]);
    expect(result).toBe(false);
  });
});

describe('extractPhaseMemory', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `auto-memory-full-${Date.now()}`);
    mkdirSync(testDir, { recursive: true });
    writeFileSync(join(testDir, 'architecture.md'), '# Architecture\n');
    writeFileSync(join(testDir, 'conventions.md'), '# Conventions\n');
    writeFileSync(join(testDir, 'milestones.md'), '# Milestones\n');
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('extracts both decisions and lessons in one pass', () => {
    const summary = `## Key Decisions

- [34-01] Use BOM validation for all phases
- [34-02] Scanner pattern matching approach

## Deviations

- DEVIATION: Added extra error handling for edge cases

## Files Changed
`;
    const result = extractPhaseMemory(testDir, 34, 'bug-hunter', summary);
    expect(result.decisions_extracted).toBe(2);
    expect(result.lessons_extracted).toBe(1);
    expect(result.errors).toHaveLength(0);
  });

  it('handles missing memory directory', () => {
    const result = extractPhaseMemory('/nonexistent/dir', 34, 'bug-hunter', 'content');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('Memory directory not found');
  });

  it('handles summary with no extractable content', () => {
    const result = extractPhaseMemory(testDir, 34, 'bug-hunter', '## Files Changed\n- file1.ts\n');
    expect(result.decisions_extracted).toBe(0);
    expect(result.lessons_extracted).toBe(0);
    expect(result.errors).toHaveLength(0);
  });
});

describe('extractPhaseMemory onExtracted callback', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `auto-memory-callback-${Date.now()}`);
    mkdirSync(testDir, { recursive: true });
    writeFileSync(join(testDir, 'architecture.md'), '# Architecture\n');
    writeFileSync(join(testDir, 'conventions.md'), '# Conventions\n');
    writeFileSync(join(testDir, 'milestones.md'), '# Milestones\n');
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('calls onExtracted callback when content is extracted', () => {
    const summary = `## Key Decisions

- [34-01] Use BOM validation for all phases
- [34-02] Scanner pattern matching approach

## Deviations

- DEVIATION: Added extra error handling for edge cases

## Files Changed
`;
    const onExtracted = vi.fn();
    extractPhaseMemory(testDir, 34, 'bug-hunter', summary, onExtracted);

    expect(onExtracted).toHaveBeenCalledOnce();
    const callArg = onExtracted.mock.calls[0][0];
    expect(callArg).toHaveProperty('decisions_extracted');
    expect(callArg).toHaveProperty('lessons_extracted');
    expect(callArg).toHaveProperty('phaseNumber', 34);
    expect(callArg).toHaveProperty('slug', 'bug-hunter');
  });

  it('does not call onExtracted when no content extracted', () => {
    const onExtracted = vi.fn();
    extractPhaseMemory(testDir, 34, 'bug-hunter', '## Files Changed\n- file1.ts\n', onExtracted);

    expect(onExtracted).not.toHaveBeenCalled();
  });

  it('catches errors thrown by onExtracted callback', () => {
    const summary = `## Key Decisions

- [34-01] Use BOM validation for all phases

## Files Changed
`;
    const onExtracted = vi.fn().mockImplementation(() => { throw new Error('test error'); });
    const result = extractPhaseMemory(testDir, 34, 'bug-hunter', summary, onExtracted);

    // Function should return without throwing
    expect(result.decisions_extracted).toBe(1);
    expect(result.errors).toHaveLength(0);
  });
});
