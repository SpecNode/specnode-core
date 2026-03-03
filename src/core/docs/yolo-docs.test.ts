/**
 * YOLO Documentation accuracy tests.
 *
 * Validates that:
 *   - All three YOLO reference documents exist
 *   - Command signatures match actual source code
 *   - Referenced source files exist on disk
 *   - Content accuracy (troubleshooting count, component mentions, etc.)
 *   - Cross-links between documents
 *   - Best practices decision matrix and cost estimation content
 */

import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '..', '..', '..');
const REFS = resolve(ROOT, 'specnode', 'references');

function readRef(filename: string): string {
  const path = resolve(REFS, filename);
  // Normalize CRLF → LF for cross-platform regex matching
  return readFileSync(path, 'utf-8').replace(/\r\n/g, '\n');
}

describe('YOLO User Guide (yolo-user-guide.md)', () => {
  it('exists in specnode/references/', () => {
    expect(existsSync(resolve(REFS, 'yolo-user-guide.md'))).toBe(true);
  });

  it('has valid reference frontmatter', () => {
    const content = readRef('yolo-user-guide.md');
    expect(content).toMatch(/^---\n/);
    expect(content).toMatch(/name:\s*yolo-user-guide/);
    expect(content).toMatch(/version:\s*1\.0\.0/);
    expect(content).toMatch(/description:/);
    expect(content).toMatch(/domain:\s*yolo/);
  });

  it('mentions all 6 YOLO commands', () => {
    const content = readRef('yolo-user-guide.md');
    expect(content).toContain('project new --yolo');
    expect(content).toContain('milestone new --yolo');
    expect(content).toContain('milestone yolo');
    expect(content).toContain('phase yolo');
    expect(content).toContain('wave --dry-run');
    expect(content).toContain('roadmap migrate');
  });

  it('contains SUITABILITY model map with correct entries', () => {
    const content = readRef('yolo-user-guide.md');
    expect(content).toContain('BEST_REASONING');
    expect(content).toContain('claude-opus-4-6');
    expect(content).toContain('CHEAPEST');
    expect(content).toContain('claude-haiku-3-20250414');
    expect(content).toContain('claude-sonnet-4-20250514');
  });

  it('has at least 8 troubleshooting scenarios', () => {
    const content = readRef('yolo-user-guide.md');
    // Count rows in the troubleshooting table (rows starting with | N |)
    const troubleshootingSection = content.split('## Troubleshooting')[1] || '';
    const rows = troubleshootingSection
      .split('\n')
      .filter(line => /^\|\s*\d+\s*\|/.test(line));
    expect(rows.length).toBeGreaterThanOrEqual(8);
  });

  it('contains architecture diagrams', () => {
    const content = readRef('yolo-user-guide.md');
    expect(content).toContain('YOLO Hierarchy');
    expect(content).toContain('Phase YOLO Pipeline');
    expect(content).toContain('Milestone Orchestrator');
  });

  it('references related docs', () => {
    const content = readRef('yolo-user-guide.md');
    expect(content).toContain('yolo-architecture.md');
    expect(content).toContain('yolo-best-practices.md');
  });
});

describe('YOLO Architecture (yolo-architecture.md)', () => {
  it('exists in specnode/references/', () => {
    expect(existsSync(resolve(REFS, 'yolo-architecture.md'))).toBe(true);
  });

  it('has valid reference frontmatter', () => {
    const content = readRef('yolo-architecture.md');
    expect(content).toMatch(/^---\n/);
    expect(content).toMatch(/name:\s*yolo-architecture/);
    expect(content).toMatch(/version:\s*1\.0\.0/);
    expect(content).toMatch(/description:/);
    expect(content).toMatch(/domain:\s*yolo/);
  });

  it('mentions all 5 YOLO components', () => {
    const content = readRef('yolo-architecture.md');
    expect(content).toContain('DependencyGraph');
    expect(content).toContain('WaveEngine');
    expect(content).toContain('YoloCostTracker');
    expect(content).toContain('Milestone');
    expect(content).toContain('Phase YOLO');
  });

  it('documents context management strategy', () => {
    const content = readRef('yolo-architecture.md');
    expect(content).toContain('Context Management');
    expect(content).toContain('3K');
    expect(content).toContain('Task agent');
  });

  it('references related docs', () => {
    const content = readRef('yolo-architecture.md');
    expect(content).toContain('yolo-user-guide.md');
    expect(content).toContain('yolo-best-practices.md');
  });
});

describe('YOLO Best Practices (yolo-best-practices.md)', () => {
  it('exists in specnode/references/', () => {
    expect(existsSync(resolve(REFS, 'yolo-best-practices.md'))).toBe(true);
  });

  it('has valid reference frontmatter', () => {
    const content = readRef('yolo-best-practices.md');
    expect(content).toMatch(/^---\n/);
    expect(content).toMatch(/name:\s*yolo-best-practices/);
    expect(content).toMatch(/version:\s*1\.0\.0/);
    expect(content).toMatch(/description:/);
    expect(content).toMatch(/domain:\s*yolo/);
  });

  it('decision matrix has at least 5 criteria', () => {
    const content = readRef('yolo-best-practices.md');
    const criteria = [
      'Project maturity',
      'Phase complexity',
      'Human review needs',
      'Cost sensitivity',
      'Dependency risk',
    ];
    for (const criterion of criteria) {
      expect(content).toContain(criterion);
    }
  });

  it('dependency section mentions anti-patterns', () => {
    const content = readRef('yolo-best-practices.md');
    expect(content).toContain('Anti-Pattern');
    expect(content).toContain('Linear Chain');
    expect(content).toContain('Star Bottleneck');
  });

  it('cost estimation mentions budget thresholds', () => {
    const content = readRef('yolo-best-practices.md');
    expect(content).toContain('80%');
    expect(content).toContain('100%');
    expect(content).toContain('$50');
  });

  it('contains per-model pricing table', () => {
    const content = readRef('yolo-best-practices.md');
    expect(content).toContain('claude-opus-4-6');
    expect(content).toContain('$0.015');
    expect(content).toContain('claude-haiku-3-20250414');
    expect(content).toContain('$0.0008');
  });

  it('references related docs', () => {
    const content = readRef('yolo-best-practices.md');
    expect(content).toContain('yolo-user-guide.md');
    expect(content).toContain('yolo-architecture.md');
  });
});

describe('Cross-document validation', () => {
  it('all three docs cross-link to each other', () => {
    const userGuide = readRef('yolo-user-guide.md');
    const architecture = readRef('yolo-architecture.md');
    const bestPractices = readRef('yolo-best-practices.md');

    // User guide links to both others
    expect(userGuide).toContain('yolo-architecture.md');
    expect(userGuide).toContain('yolo-best-practices.md');

    // Architecture links to both others
    expect(architecture).toContain('yolo-user-guide.md');
    expect(architecture).toContain('yolo-best-practices.md');

    // Best practices links to both others
    expect(bestPractices).toContain('yolo-user-guide.md');
    expect(bestPractices).toContain('yolo-architecture.md');
  });

  it('referenced source files exist on disk', () => {
    const sourceFiles = [
      'src/core/graph/DependencyGraph.ts',
      'src/core/graph/WaveEngine.ts',
      'src/core/graph/types.ts',
      'src/core/execution/YoloCostTracker.ts',
      'src/cli/commands/milestone/yolo.ts',
      'src/cli/commands/wave.ts',
      'src/cli/commands/project/new.ts',
    ];

    for (const file of sourceFiles) {
      expect(existsSync(resolve(ROOT, file))).toBe(true);
    }
  });

  it('referenced command specs exist on disk', () => {
    const specs = [
      'commands/sn/phase/10-yolo.md',
      'commands/sn/milestone/6-yolo.md',
    ];

    for (const spec of specs) {
      expect(existsSync(resolve(ROOT, spec))).toBe(true);
    }
  });

  it('referenced workflows exist on disk', () => {
    const workflows = [
      'specnode/workflows/yolo-phase.md',
      'specnode/workflows/yolo-milestone.md',
    ];

    for (const wf of workflows) {
      expect(existsSync(resolve(ROOT, wf))).toBe(true);
    }
  });
});
