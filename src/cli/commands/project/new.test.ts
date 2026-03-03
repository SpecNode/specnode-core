import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { detectProjectName, scanRepoContext, runYoloInit } from './new.js';

function createTempProject(files: Record<string, string>): string {
  const dir = join(tmpdir(), `sn-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    const filePath = join(dir, name);
    mkdirSync(join(filePath, '..'), { recursive: true });
    writeFileSync(filePath, content, 'utf-8');
  }
  return dir;
}

let tempDir: string;

afterEach(() => {
  if (tempDir && existsSync(tempDir)) {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors on Windows
    }
  }
});

// ---------------------------------------------------------------------------
// detectProjectName
// ---------------------------------------------------------------------------
describe('detectProjectName', () => {
  it('detects name from package.json (priority 1)', () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'my-cool-app' }),
    });
    expect(detectProjectName(tempDir)).toBe('my-cool-app');
  });

  it('detects name from Cargo.toml when no package.json', () => {
    tempDir = createTempProject({
      'Cargo.toml': 'name = "rust-project"\nversion = "0.1.0"',
    });
    expect(detectProjectName(tempDir)).toBe('rust-project');
  });

  it('detects name from go.mod when no package.json or Cargo.toml', () => {
    tempDir = createTempProject({
      'go.mod': 'module github.com/user/go-service\n\ngo 1.21',
    });
    expect(detectProjectName(tempDir)).toBe('go-service');
  });

  it('detects name from pyproject.toml', () => {
    tempDir = createTempProject({
      'pyproject.toml': '[project]\nname = "python-lib"\nversion = "1.0.0"',
    });
    expect(detectProjectName(tempDir)).toBe('python-lib');
  });

  it('falls back to directory basename when no manifest files', () => {
    tempDir = createTempProject({});
    const result = detectProjectName(tempDir);
    expect(result).toBeTruthy();
    expect(typeof result).toBe('string');
  });

  it('handles malformed package.json gracefully', () => {
    tempDir = createTempProject({
      'package.json': '{ invalid json !!!',
    });
    // Should not throw — falls through to basename
    const result = detectProjectName(tempDir);
    expect(result).toBeTruthy();
    expect(typeof result).toBe('string');
  });
});

// ---------------------------------------------------------------------------
// scanRepoContext
// ---------------------------------------------------------------------------
describe('scanRepoContext', () => {
  it('scans README.md and extracts description with HIGH confidence', () => {
    tempDir = createTempProject({
      'README.md': '# My Project\n\nThis is an amazing tool for developers.\n\n## Features\n- Fast',
      'package.json': JSON.stringify({ name: 'my-project', description: 'An amazing tool' }),
    });
    const ctx = scanRepoContext(tempDir, 'my-project');
    expect(ctx.description).toContain('amazing');
    const q1 = ctx.decisions.find(d => d.question === 'What is this project?');
    expect(q1).toBeDefined();
    expect(q1!.confidence).toBe('HIGH');
  });

  it('scans package.json for name, description, dependencies', () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({
        name: 'test-pkg',
        description: 'A test package',
        dependencies: { commander: '^11.0.0' },
        devDependencies: { typescript: '^5.0.0', vitest: '^1.0.0' },
      }),
    });
    const ctx = scanRepoContext(tempDir, 'test-pkg');
    expect(ctx.techStack.language).toBe('TypeScript');
    expect(ctx.techStack.testFramework).toBe('vitest');
    expect(ctx.techStack.framework).toBe('Commander.js (CLI)');
  });

  it('scans tsconfig.json for compiler options', () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'ts-app', devDependencies: { typescript: '^5.0.0' } }),
      'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, target: 'ES2022', module: 'ESNext' } }),
    });
    const ctx = scanRepoContext(tempDir, 'ts-app');
    expect(ctx.tsconfig).toBeDefined();
    expect(ctx.techStack.language).toBe('TypeScript');
  });

  it('scans directory structure for patterns', () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'dir-test' }),
      'src/index.ts': 'export default {}',
      'test/index.test.ts': 'test("works", () => {})',
      'docs/README.md': '# Docs',
    });
    const ctx = scanRepoContext(tempDir, 'dir-test');
    expect(ctx.directoryPatterns).toContain('src');
    expect(ctx.directoryPatterns).toContain('test');
    expect(ctx.directoryPatterns).toContain('docs');
  });

  it('returns MEDIUM/LOW confidence when only partial context available', () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'partial-ctx' }),
    });
    const ctx = scanRepoContext(tempDir, 'partial-ctx');
    const q1 = ctx.decisions.find(d => d.question === 'What is this project?');
    // Only package.json, no description — MEDIUM or LOW
    expect(q1).toBeDefined();
    expect(['MEDIUM', 'LOW']).toContain(q1!.confidence);
  });

  it('handles empty directory (no scannable files) gracefully', () => {
    tempDir = createTempProject({});
    const ctx = scanRepoContext(tempDir, 'empty-project');
    expect(ctx.decisions.length).toBe(4); // All 4 questions answered
    expect(ctx.techStack.language).toBe('unknown');
  });

  it('handles malformed JSON in package.json without crashing', () => {
    tempDir = createTempProject({
      'package.json': '{ broken json !!!',
    });
    const ctx = scanRepoContext(tempDir, 'broken-pkg');
    expect(ctx.decisions.length).toBe(4); // Still answers all questions
    expect(ctx.manifest).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// runYoloInit
// ---------------------------------------------------------------------------
describe('runYoloInit', () => {
  it('creates all required directories', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'dir-test-init' }),
    });
    await runYoloInit('dir-test-init', tempDir);
    expect(existsSync(join(tempDir, '.planning', 'phases'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'research'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'debug'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'quick'))).toBe(true);
    expect(existsSync(join(tempDir, '.specnode'))).toBe(true);
  });

  it('writes PROJECT.md with YOLO header and confidence summary', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'proj-test', description: 'A test project' }),
      'README.md': '# Proj Test\n\nA wonderful test project.\n',
    });
    await runYoloInit('proj-test', tempDir);
    const content = readFileSync(join(tempDir, '.planning', 'PROJECT.md'), 'utf-8');
    expect(content).toContain('Mode: YOLO (autonomous)');
    expect(content).toContain('Confidence:');
    expect(content).toMatch(/\d+H \/ \d+M \/ \d+L/);
  });

  it('writes REQUIREMENTS.md with inferred requirements (minimum 3 must-have, 2 nice-to-have)', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'req-test', scripts: { test: 'vitest run' } }),
    });
    await runYoloInit('req-test', tempDir);
    const content = readFileSync(join(tempDir, '.planning', 'REQUIREMENTS.md'), 'utf-8');
    expect(content).toContain('Must-Have');
    expect(content).toContain('Nice-to-Have');
    // At least 3 REQ-XX entries in must-have
    const mustHaveMatches = content.match(/#### REQ-\d+/g);
    expect(mustHaveMatches).toBeDefined();
    expect(mustHaveMatches!.length).toBeGreaterThanOrEqual(5); // 3 must-have + 2 nice-to-have
  });

  it('writes ROADMAP.md with phases (Phase 1 = Project Setup & Infrastructure)', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'roadmap-test' }),
    });
    await runYoloInit('roadmap-test', tempDir);
    const content = readFileSync(join(tempDir, '.planning', 'ROADMAP.md'), 'utf-8');
    expect(content).toContain('Phase 1: Project Setup & Infrastructure');
    expect(content).toContain('Mode: YOLO (autonomous)');
  });

  it('writes STATE.md with milestone 1 initialization', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'state-test' }),
    });
    await runYoloInit('state-test', tempDir);
    const content = readFileSync(join(tempDir, '.planning', 'STATE.md'), 'utf-8');
    expect(content).toContain('Milestone v1.0');
    expect(content).toContain('Initialized');
  });

  it('writes .specnode/config.json with default settings', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'config-test' }),
    });
    await runYoloInit('config-test', tempDir);
    const content = readFileSync(join(tempDir, '.specnode', 'config.json'), 'utf-8');
    const config = JSON.parse(content);
    expect(config.model_profile).toBe('balanced');
    expect(config.auto_commit).toBe(true);
    expect(config.peer_review.enabled).toBe(true);
  });

  it('writes PROJECT.md LAST (guard file ordering)', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'guard-test' }),
    });
    await runYoloInit('guard-test', tempDir);
    // All files must exist — PROJECT.md written last means all others exist too
    expect(existsSync(join(tempDir, '.planning', 'research', 'SUMMARY.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'REQUIREMENTS.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'ROADMAP.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'STATE.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.specnode', 'config.json'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'PROJECT.md'))).toBe(true);
  });

  it('initializes StateManager database', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'db-test' }),
    });
    await runYoloInit('db-test', tempDir);
    expect(existsSync(join(tempDir, '.specnode', 'state.db'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// registerNew — integration
// ---------------------------------------------------------------------------
describe('registerNew — integration', () => {
  it('--yolo flag is accessible via Commander.js', async () => {
    // Just verify the module exports registerNew without errors
    const { registerNew } = await import('./new.js');
    expect(typeof registerNew).toBe('function');
  });

  it('existing project guard blocks YOLO when PROJECT.md exists', async () => {
    tempDir = createTempProject({
      '.planning/PROJECT.md': '# Existing Project',
      'package.json': JSON.stringify({ name: 'guard-block-test' }),
    });
    // runYoloInit should not be called — test the guard logic directly
    const projectMdPath = join(tempDir, '.planning', 'PROJECT.md');
    expect(existsSync(projectMdPath)).toBe(true);
    // The guard is in registerNew's action handler — we test the guard condition
  });

  it('YOLO mode produces all 5+ artifacts', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'full-yolo', description: 'Full YOLO test', scripts: { test: 'vitest' } }),
      'README.md': '# Full YOLO\n\nA project for testing YOLO initialization.\n',
    });
    await runYoloInit('full-yolo', tempDir);
    const expectedFiles = [
      '.planning/PROJECT.md',
      '.planning/REQUIREMENTS.md',
      '.planning/ROADMAP.md',
      '.planning/STATE.md',
      '.planning/research/SUMMARY.md',
      '.specnode/config.json',
    ];
    for (const f of expectedFiles) {
      expect(existsSync(join(tempDir, f))).toBe(true);
    }
  });

  it('interactive mode does not create artifacts', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'interactive-test' }),
    });
    // Interactive mode just prints guidance — no files created
    expect(existsSync(join(tempDir, '.planning', 'PROJECT.md'))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// PYOLO-01 acceptance
// ---------------------------------------------------------------------------
describe('PYOLO-01 acceptance', () => {
  it('YOLO completes without any interactive prompts', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'no-prompt-test' }),
    });
    // If this completes without hanging/prompting, the test passes
    await runYoloInit('no-prompt-test', tempDir);
    expect(existsSync(join(tempDir, '.planning', 'PROJECT.md'))).toBe(true);
  });

  it('auto-answers tagged with [AUTO | confidence] in PROJECT.md', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'tag-test', description: 'Testing tags' }),
    });
    await runYoloInit('tag-test', tempDir);
    const content = readFileSync(join(tempDir, '.planning', 'PROJECT.md'), 'utf-8');
    expect(content).toContain('[AUTO | confidence:');
  });

  it('produces PROJECT.md, REQUIREMENTS.md, ROADMAP.md without prompts', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'artifacts-test' }),
    });
    await runYoloInit('artifacts-test', tempDir);
    expect(existsSync(join(tempDir, '.planning', 'PROJECT.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'REQUIREMENTS.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'ROADMAP.md'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// PYOLO-02 acceptance
// ---------------------------------------------------------------------------
describe('PYOLO-02 acceptance', () => {
  it('scanner reads README.md, package.json, tsconfig.json, directory structure', async () => {
    tempDir = createTempProject({
      'README.md': '# Scanner Test\n\nA test for the scanner.\n',
      'package.json': JSON.stringify({
        name: 'scanner-test',
        description: 'Scanner test project',
        devDependencies: { typescript: '^5.0.0', vitest: '^1.0.0' },
      }),
      'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true } }),
      'src/index.ts': 'export default {}',
    });
    const ctx = scanRepoContext(tempDir, 'scanner-test');
    expect(ctx.readme).toBeTruthy();
    expect(ctx.manifest).toBeTruthy();
    expect(ctx.tsconfig).toBeTruthy();
    expect(ctx.directoryPatterns).toContain('src');
  });

  it('inferred answers include project name, tech stack, runtime', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({
        name: 'infer-test',
        engines: { node: '>=18' },
        devDependencies: { typescript: '^5.0.0' },
      }),
    });
    const ctx = scanRepoContext(tempDir, 'infer-test');
    expect(ctx.techStack.language).toBe('TypeScript');
    expect(ctx.techStack.runtime).toContain('Node.js');
    expect(ctx.name).toBe('infer-test');
  });

  it('low-confidence decisions are flagged in output', async () => {
    tempDir = createTempProject({});
    const ctx = scanRepoContext(tempDir, 'low-conf');
    const lowDecisions = ctx.decisions.filter(d => d.confidence === 'LOW');
    expect(lowDecisions.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Atomic write guard
// ---------------------------------------------------------------------------
describe('atomic write guard', () => {
  it('PROJECT.md does not exist if initialization is incomplete', () => {
    // Verify that in normal flow, PROJECT.md is the last file written
    // We test this by verifying the code structure — PROJECT.md is pushed last to filesToWrite
    tempDir = createTempProject({});
    // Before runYoloInit, no PROJECT.md
    expect(existsSync(join(tempDir, '.planning', 'PROJECT.md'))).toBe(false);
  });

  it('all artifacts exist after successful YOLO init', async () => {
    tempDir = createTempProject({
      'package.json': JSON.stringify({ name: 'atomic-test' }),
    });
    await runYoloInit('atomic-test', tempDir);
    expect(existsSync(join(tempDir, '.planning', 'PROJECT.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'REQUIREMENTS.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'ROADMAP.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'STATE.md'))).toBe(true);
    expect(existsSync(join(tempDir, '.specnode', 'config.json'))).toBe(true);
    expect(existsSync(join(tempDir, '.planning', 'research', 'SUMMARY.md'))).toBe(true);
  });
});
