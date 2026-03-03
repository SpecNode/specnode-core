import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'fs';
import { join, basename } from 'path';
import { StateManager } from '../../../core/StateManager.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface DecisionEntry {
  question: string;
  answer: string;
  sources: string[];
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  rationale: string;
}

interface TechStack {
  language: string;
  runtime: string;
  framework: string;
  buildTool: string;
  testFramework: string;
  linter: string;
  packageManager: string;
}

interface RepoContext {
  name: string;
  description: string;
  techStack: TechStack;
  readme: string | null;
  manifest: Record<string, unknown> | null;
  tsconfig: Record<string, unknown> | null;
  directoryPatterns: string[];
  decisions: DecisionEntry[];
  sourceFileCount: number;
  hasCI: boolean;
}

// ---------------------------------------------------------------------------
// detectProjectName
// ---------------------------------------------------------------------------

export function detectProjectName(cwd: string): string {
  // 1. package.json
  try {
    const pkgPath = join(cwd, 'package.json');
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
      if (typeof pkg.name === 'string' && pkg.name.trim()) {
        return pkg.name.trim();
      }
    }
  } catch {
    // Malformed package.json — fall through
  }

  // 2. Cargo.toml
  try {
    const cargoPath = join(cwd, 'Cargo.toml');
    if (existsSync(cargoPath)) {
      const content = readFileSync(cargoPath, 'utf-8');
      const match = content.match(/^name\s*=\s*"([^"]+)"/m);
      if (match) return match[1];
    }
  } catch {
    // Unreadable — fall through
  }

  // 3. go.mod
  try {
    const goModPath = join(cwd, 'go.mod');
    if (existsSync(goModPath)) {
      const content = readFileSync(goModPath, 'utf-8');
      const firstLine = content.split('\n')[0] || '';
      const match = firstLine.match(/^module\s+(\S+)/);
      if (match) {
        const parts = match[1].split('/');
        return parts[parts.length - 1];
      }
    }
  } catch {
    // Unreadable — fall through
  }

  // 4. pyproject.toml
  try {
    const pyPath = join(cwd, 'pyproject.toml');
    if (existsSync(pyPath)) {
      const content = readFileSync(pyPath, 'utf-8');
      const match = content.match(/^name\s*=\s*"([^"]+)"/m);
      if (match) return match[1];
    }
  } catch {
    // Unreadable — fall through
  }

  // 5. Fallback: directory basename
  return basename(cwd);
}

// ---------------------------------------------------------------------------
// scanRepoContext
// ---------------------------------------------------------------------------

export function scanRepoContext(cwd: string, projectName: string): RepoContext {
  const decisions: DecisionEntry[] = [];
  let readme: string | null = null;
  let manifest: Record<string, unknown> | null = null;
  let tsconfig: Record<string, unknown> | null = null;
  const directoryPatterns: string[] = [];
  let sourceFileCount = 0;
  let hasCI = false;

  const techStack: TechStack = {
    language: 'unknown',
    runtime: 'unknown',
    framework: 'none',
    buildTool: 'none',
    testFramework: 'none',
    linter: 'none',
    packageManager: 'unknown',
  };

  let description = '';

  // --- 1. README.md ---
  try {
    const readmePath = join(cwd, 'README.md');
    if (existsSync(readmePath)) {
      readme = readFileSync(readmePath, 'utf-8');
      // Extract first paragraph after first heading
      const lines = readme.split('\n');
      let foundHeading = false;
      const paragraphLines: string[] = [];
      for (const line of lines) {
        if (!foundHeading && line.startsWith('#')) {
          foundHeading = true;
          continue;
        }
        if (foundHeading) {
          if (line.trim() === '' && paragraphLines.length > 0) break;
          if (line.trim() !== '' && !line.startsWith('#')) {
            paragraphLines.push(line.trim());
          } else if (paragraphLines.length > 0) {
            break;
          }
        }
      }
      if (paragraphLines.length > 0) {
        description = paragraphLines.join(' ');
      }
    }
  } catch {
    // README not found or unreadable — skip
  }

  // --- 2. package.json ---
  try {
    const pkgPath = join(cwd, 'package.json');
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
      manifest = pkg;

      techStack.language = 'TypeScript';
      techStack.packageManager = 'npm';

      if (pkg.description && typeof pkg.description === 'string') {
        if (!description) {
          description = pkg.description;
        } else {
          // Merge: already have README description
          description = `${description} ${pkg.description}`;
        }
      }

      // Runtime detection
      if (pkg.engines?.node) {
        techStack.runtime = `Node.js ${pkg.engines.node}`;
      } else {
        techStack.runtime = 'Node.js';
      }

      // Test framework
      if (pkg.devDependencies?.vitest || pkg.dependencies?.vitest) {
        techStack.testFramework = 'vitest';
      } else if (pkg.devDependencies?.jest || pkg.dependencies?.jest) {
        techStack.testFramework = 'jest';
      } else if (pkg.devDependencies?.mocha || pkg.dependencies?.mocha) {
        techStack.testFramework = 'mocha';
      }

      // Build tool
      if (pkg.devDependencies?.vite || pkg.dependencies?.vite) {
        techStack.buildTool = 'vite';
      } else if (pkg.devDependencies?.webpack || pkg.dependencies?.webpack) {
        techStack.buildTool = 'webpack';
      } else if (pkg.devDependencies?.esbuild || pkg.dependencies?.esbuild) {
        techStack.buildTool = 'esbuild';
      } else if (pkg.devDependencies?.typescript || pkg.dependencies?.typescript) {
        techStack.buildTool = 'tsc';
      }

      // Framework
      if (pkg.dependencies?.next) {
        techStack.framework = 'Next.js';
      } else if (pkg.dependencies?.express) {
        techStack.framework = 'Express';
      } else if (pkg.dependencies?.fastify) {
        techStack.framework = 'Fastify';
      } else if (pkg.dependencies?.commander) {
        techStack.framework = 'Commander.js (CLI)';
      }

      // Linter
      if (pkg.devDependencies?.eslint || pkg.dependencies?.eslint) {
        techStack.linter = 'eslint';
      } else if (pkg.devDependencies?.biome) {
        techStack.linter = 'biome';
      }

      // Language refinement
      if (pkg.devDependencies?.typescript || pkg.dependencies?.typescript) {
        techStack.language = 'TypeScript';
      } else {
        techStack.language = 'JavaScript';
      }
    }
  } catch {
    // Invalid JSON or missing — skip, log warning
  }

  // --- 3. tsconfig.json ---
  try {
    const tsconfigPath = join(cwd, 'tsconfig.json');
    if (existsSync(tsconfigPath)) {
      // Read and strip comments (basic: remove // comments outside strings)
      let raw = readFileSync(tsconfigPath, 'utf-8');
      raw = raw.replace(/\/\/.*$/gm, '');
      tsconfig = JSON.parse(raw);
      techStack.language = 'TypeScript';
    }
  } catch {
    // Missing or invalid tsconfig — skip
  }

  // --- 4. Directory structure ---
  try {
    const entries = readdirSync(cwd, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const name = entry.name;
        if (['src', 'lib', 'test', 'tests', '__tests__', 'docs', 'scripts', 'dist', 'build', 'config', 'public', 'assets'].includes(name)) {
          directoryPatterns.push(name);
        }
      }
    }

    // Count source files (first level of src/)
    try {
      const srcPath = join(cwd, 'src');
      if (existsSync(srcPath)) {
        const countFiles = (dir: string, depth: number): number => {
          if (depth > 2) return 0;
          let count = 0;
          try {
            const items = readdirSync(dir, { withFileTypes: true });
            for (const item of items) {
              if (item.isFile() && /\.(ts|js|tsx|jsx|py|rs|go|java)$/.test(item.name)) {
                count++;
              } else if (item.isDirectory() && !item.name.startsWith('.') && item.name !== 'node_modules') {
                count += countFiles(join(dir, item.name), depth + 1);
              }
            }
          } catch {
            // Permission error — skip
          }
          return count;
        };
        sourceFileCount = countFiles(srcPath, 0);
      }
    } catch {
      // Cannot scan src — skip
    }
  } catch {
    // Cannot read directory — skip
  }

  // --- 5. CI detection ---
  try {
    const ghWorkflowsPath = join(cwd, '.github', 'workflows');
    if (existsSync(ghWorkflowsPath)) {
      const files = readdirSync(ghWorkflowsPath);
      hasCI = files.some(f => f.endsWith('.yml') || f.endsWith('.yaml'));
    }
  } catch {
    // No CI — skip
  }

  // --- Build decisions ---

  // Q1: What is this project?
  const q1Sources: string[] = [];
  let q1Confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  if (readme && description) q1Sources.push('README.md');
  if (manifest && (manifest as Record<string, unknown>).description) q1Sources.push('package.json');
  if (q1Sources.length >= 2) q1Confidence = 'HIGH';
  else if (q1Sources.length === 1) q1Confidence = 'MEDIUM';
  decisions.push({
    question: 'What is this project?',
    answer: description || `A project named ${projectName}.`,
    sources: q1Sources.length > 0 ? q1Sources : ['directory name'],
    confidence: q1Confidence,
    rationale: q1Sources.length >= 2
      ? 'Found in both README.md and package.json'
      : q1Sources.length === 1
        ? `Found in ${q1Sources[0]} only`
        : 'No explicit description found — using project name as fallback',
  });

  // Q2: Who is the user?
  const keywords = (manifest as Record<string, unknown>)?.keywords;
  let q2Answer = 'Software developers';
  let q2Confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  const q2Sources: string[] = [];
  if (Array.isArray(keywords) && keywords.length > 0) {
    q2Sources.push('package.json keywords');
    q2Confidence = 'MEDIUM';
    const kws = keywords.map(String).join(', ');
    if (keywords.some((k: unknown) => String(k).includes('cli'))) {
      q2Answer = 'Developers using the command line';
    } else if (keywords.some((k: unknown) => String(k).includes('web'))) {
      q2Answer = 'Web application users';
    } else if (keywords.some((k: unknown) => String(k).includes('library') || String(k).includes('lib'))) {
      q2Answer = `Developers integrating the ${projectName} library`;
    } else {
      q2Answer = `Developers working with ${kws}`;
    }
  } else if (techStack.framework.includes('CLI')) {
    q2Answer = 'Developers using the command line';
    q2Sources.push('framework detection (Commander.js)');
    q2Confidence = 'MEDIUM';
  }
  decisions.push({
    question: 'Who is the user?',
    answer: q2Answer,
    sources: q2Sources.length > 0 ? q2Sources : ['heuristic'],
    confidence: q2Confidence,
    rationale: q2Sources.length > 0
      ? `Inferred from ${q2Sources.join(' + ')}`
      : 'No explicit audience information found — using generic developer persona',
  });

  // Q3: Current state?
  let q3Answer: string;
  const q3Confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'HIGH';
  if (sourceFileCount > 20) {
    q3Answer = 'Existing codebase with active development';
  } else if (sourceFileCount > 0) {
    q3Answer = 'Early development — initial structure in place';
  } else {
    q3Answer = 'Greenfield — no source files yet';
  }
  decisions.push({
    question: 'What is the current state?',
    answer: q3Answer,
    sources: ['directory structure', 'source file count'],
    confidence: q3Confidence,
    rationale: `Detected ${sourceFileCount} source files in src/ directory`,
  });

  // Q4: Milestone 1 goal?
  let q4Answer = 'Set up development infrastructure and core project structure.';
  let q4Confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  const q4Sources: string[] = [];

  // Check README for TODO/Roadmap/Goals sections
  if (readme) {
    const todoMatch = readme.match(/##\s*(TODO|Roadmap|Next\s*Steps?|Goals?)\s*\n([\s\S]*?)(?=\n##\s|\n$)/i);
    if (todoMatch) {
      const items = todoMatch[2]
        .split('\n')
        .filter(l => l.trim().startsWith('-') || l.trim().startsWith('*') || /^\d+\./.test(l.trim()))
        .slice(0, 3)
        .map(l => l.replace(/^[\s\-*\d.]+/, '').trim())
        .filter(Boolean);
      if (items.length > 0) {
        q4Answer = items.join('; ');
        q4Confidence = 'MEDIUM';
        q4Sources.push('README.md');
      }
    }
  }

  // Fallback: infer from package.json scripts
  if (q4Confidence === 'LOW' && manifest) {
    const scripts = (manifest as Record<string, unknown>).scripts as Record<string, unknown> | undefined;
    if (scripts) {
      const scriptKeys = Object.keys(scripts);
      const goals: string[] = [];
      if (scriptKeys.includes('test')) goals.push('establish test infrastructure');
      if (scriptKeys.includes('build')) goals.push('set up build pipeline');
      if (scriptKeys.includes('lint')) goals.push('configure linting');
      if (goals.length > 0) {
        q4Answer = goals.join(', ') + '.';
        q4Confidence = 'LOW';
        q4Sources.push('package.json scripts');
      }
    }
  }

  decisions.push({
    question: 'What is the goal for the first milestone?',
    answer: q4Answer,
    sources: q4Sources.length > 0 ? q4Sources : ['fallback default'],
    confidence: q4Confidence,
    rationale: q4Confidence === 'MEDIUM'
      ? 'Extracted from README roadmap/goals section'
      : q4Sources.includes('package.json scripts')
        ? 'Inferred from existing package.json scripts'
        : 'No explicit goals found — using standard infrastructure setup as default',
  });

  return {
    name: projectName,
    description: description || `A project named ${projectName}.`,
    techStack,
    readme,
    manifest,
    tsconfig,
    directoryPatterns,
    decisions,
    sourceFileCount,
    hasCI,
  };
}

// ---------------------------------------------------------------------------
// runYoloInit
// ---------------------------------------------------------------------------

export async function runYoloInit(projectName: string, cwd: string): Promise<void> {
  console.log(chalk.cyan(`\nYOLO Mode — Initializing project: ${projectName}\n`));

  // a. Create directory structure
  const dirs = ['.planning/phases', '.planning/research', '.planning/debug', '.planning/quick', '.specnode'];
  for (const dir of dirs) {
    mkdirSync(join(cwd, dir), { recursive: true });
  }

  // b. Scan repository context
  console.log(chalk.dim('Scanning repository context...'));
  const context = scanRepoContext(cwd, projectName);

  // Confidence tally
  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;
  for (const d of context.decisions) {
    if (d.confidence === 'HIGH') highCount++;
    else if (d.confidence === 'MEDIUM') mediumCount++;
    else lowCount++;
  }

  const timestamp = new Date().toISOString().split('T')[0];

  // Collect files to write (PROJECT.md is LAST — guard file ordering)
  const filesToWrite: Array<{ path: string; content: string }> = [];

  // h. Write .planning/research/SUMMARY.md
  const strictMode = context.tsconfig
    ? ((context.tsconfig as Record<string, unknown>).compilerOptions as Record<string, unknown> | undefined)?.strict === true
      ? 'Yes'
      : 'No'
    : 'N/A';
  const moduleSystem = context.tsconfig
    ? String(((context.tsconfig as Record<string, unknown>).compilerOptions as Record<string, unknown> | undefined)?.module || 'unknown')
    : 'unknown';

  const summaryMd = `# Research Summary
> Mode: YOLO (autonomous)
> Generated: ${timestamp}

## Stack Analysis
| Field | Value |
|-------|-------|
| Language | ${context.techStack.language} |
| Version | ${context.manifest ? String((context.manifest as Record<string, unknown>).engines || 'not specified') : 'not specified'} |
| Runtime | ${context.techStack.runtime} |
| Framework | ${context.techStack.framework} |
| Build Tool | ${context.techStack.buildTool} |
| Test Framework | ${context.techStack.testFramework} |
| Linter | ${context.techStack.linter} |
| Package Manager | ${context.techStack.packageManager} |

## Architecture Patterns
| Pattern | Value |
|---------|-------|
| Directory Convention | ${context.directoryPatterns.length > 0 ? context.directoryPatterns.join(', ') : 'flat'} |
| Entry Points | ${context.manifest ? String((context.manifest as Record<string, unknown>).main || (context.manifest as Record<string, unknown>).bin || 'not specified') : 'not specified'} |
| Module System | ${moduleSystem} |

## Feature Inventory
${context.sourceFileCount > 0 ? `Detected ${context.sourceFileCount} source files in src/ directory.` : 'No source files detected.'}
${context.directoryPatterns.includes('test') || context.directoryPatterns.includes('tests') || context.directoryPatterns.includes('__tests__') ? 'Test directory present.' : 'No test directory detected.'}

## Risk Assessment
${context.techStack.testFramework === 'none' ? '- **RISK:** No test framework detected\n' : ''}${!context.hasCI ? '- **RISK:** No CI pipeline detected\n' : ''}${context.techStack.linter === 'none' ? '- **RISK:** No linter detected\n' : ''}${context.sourceFileCount > 100 ? '- **NOTE:** Large project (100+ source files) — complexity indicator\n' : ''}${context.techStack.testFramework !== 'none' && context.hasCI && context.techStack.linter !== 'none' ? '- No significant risks detected.\n' : ''}`;

  filesToWrite.push({ path: join(cwd, '.planning', 'research', 'SUMMARY.md'), content: summaryMd });

  // d. Write REQUIREMENTS.md
  const reqEntries: Array<{ id: string; name: string; desc: string; confidence: 'HIGH' | 'MEDIUM' | 'LOW' }> = [];
  let reqIndex = 1;

  const scripts = context.manifest
    ? (context.manifest as Record<string, unknown>).scripts as Record<string, unknown> | undefined
    : undefined;

  if (scripts && 'test' in scripts) {
    reqEntries.push({
      id: `REQ-${String(reqIndex++).padStart(2, '0')}`,
      name: 'Maintain and extend test suite',
      desc: 'The existing test suite must continue to pass and be extended for new functionality.',
      confidence: 'HIGH',
    });
  }

  if (strictMode === 'Yes') {
    reqEntries.push({
      id: `REQ-${String(reqIndex++).padStart(2, '0')}`,
      name: 'Maintain TypeScript strict compilation',
      desc: 'All code must compile under TypeScript strict mode without errors.',
      confidence: 'HIGH',
    });
  }

  if (context.hasCI) {
    reqEntries.push({
      id: `REQ-${String(reqIndex++).padStart(2, '0')}`,
      name: 'Maintain CI pipeline passing',
      desc: 'The CI pipeline must remain passing for all pull requests and merges.',
      confidence: 'HIGH',
    });
  }

  if (context.directoryPatterns.includes('src') && context.sourceFileCount > 5) {
    reqEntries.push({
      id: `REQ-${String(reqIndex++).padStart(2, '0')}`,
      name: 'Preserve existing CLI interface',
      desc: 'Existing CLI commands and their behavior must be preserved without breaking changes.',
      confidence: 'MEDIUM',
    });
  }

  // Fallback to minimum 3
  const fallbackReqs = [
    { name: 'Establish core project structure', desc: 'Create and maintain a well-organized project directory structure.' },
    { name: 'Set up development tooling', desc: 'Configure build, lint, and development workflow tools.' },
    { name: 'Create initial test infrastructure', desc: 'Set up test framework and initial test coverage.' },
  ];
  while (reqEntries.length < 3) {
    const fb = fallbackReqs[reqEntries.length];
    reqEntries.push({
      id: `REQ-${String(reqIndex++).padStart(2, '0')}`,
      name: fb.name,
      desc: fb.desc,
      confidence: 'LOW',
    });
  }

  // Nice-to-have (minimum 2)
  const niceToHave: Array<{ id: string; name: string; desc: string }> = [];
  let nthIndex = reqIndex;
  niceToHave.push({
    id: `REQ-${String(nthIndex++).padStart(2, '0')}`,
    name: 'Improve documentation coverage',
    desc: 'Add comprehensive documentation for public APIs and key modules.',
  });
  niceToHave.push({
    id: `REQ-${String(nthIndex++).padStart(2, '0')}`,
    name: 'Increase test coverage',
    desc: 'Expand test coverage to include edge cases and integration scenarios.',
  });

  const requirementsMd = `# Requirements: ${projectName}
> Mode: YOLO (autonomous)
> Milestone: v1.0
> Last updated: ${timestamp}
> Status: 0/${reqEntries.length + niceToHave.length} satisfied
> Produced by: sn:project:new --yolo

## Overview
Auto-generated requirements from codebase analysis. ${reqEntries.length} must-have and ${niceToHave.length} nice-to-have requirements identified.

## Requirements

### Must-Have
${reqEntries.map(r => `#### ${r.id}: ${r.name}
**Description:** ${r.desc}
**Acceptance Criteria:**
1. Implementation satisfies the requirement description
2. No regressions in existing functionality
**Phase:** Unassigned
**Status:** Pending
**Verified:** Not yet
**Confidence:** [AUTO | confidence: ${r.confidence}]
`).join('\n')}
### Nice-to-Have
${niceToHave.map(r => `#### ${r.id}: ${r.name}
**Description:** ${r.desc}
**Acceptance Criteria:**
1. Implementation satisfies the requirement description
2. No regressions in existing functionality
**Phase:** Unassigned
**Status:** Pending
**Verified:** Not yet
**Confidence:** [AUTO | confidence: LOW]
`).join('\n')}
## Traceability Matrix
| REQ-ID | Phase | Status | Verified Date |
|--------|-------|--------|---------------|
${reqEntries.map(r => `| ${r.id} | Unassigned | Pending | — |`).join('\n')}
${niceToHave.map(r => `| ${r.id} | Unassigned | Pending | — |`).join('\n')}
`;

  filesToWrite.push({ path: join(cwd, '.planning', 'REQUIREMENTS.md'), content: requirementsMd });

  // e. Write ROADMAP.md
  const phases: Array<{ num: number; name: string; complexity: string; deps: string }> = [];
  phases.push({ num: 1, name: 'Project Setup & Infrastructure', complexity: 'S', deps: 'None' });
  for (let i = 0; i < reqEntries.length; i++) {
    phases.push({
      num: i + 2,
      name: reqEntries[i].name,
      complexity: 'M',
      deps: '1',
    });
  }

  const roadmapMd = `# Roadmap: ${projectName}
> Mode: YOLO (autonomous)
> Last updated: ${timestamp}
> Produced by: sn-roadmapper (YOLO)
> Phases: ${phases.length}

## Milestones
- **v1.0 Initial Release** — Phases 1-${phases.length} (in progress)

## Phase Details
${phases.map(p => `### Phase ${p.num}: ${p.name}
**Goal:** ${p.name} is complete and verified.
**Depends on:** ${p.deps}
**Requirements:** ${p.num === 1 ? 'Infrastructure' : reqEntries[p.num - 2]?.id || 'N/A'}
**Success Criteria** (what must be TRUE):
  1. All tasks for this phase are implemented
  2. Tests pass without regressions
  3. Phase artifacts are committed
**Plans:** 0 plans (not started)
`).join('\n')}
## Progress
| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
${phases.map(p => `| ${p.num} | v1.0 | 0 | Not started | — |`).join('\n')}
`;

  filesToWrite.push({ path: join(cwd, '.planning', 'ROADMAP.md'), content: roadmapMd });

  // f. Write STATE.md
  const stateMd = `# Project State: ${projectName}
> Last updated: ${timestamp}
> Produced by: auto-updated

## Project Reference
See: .planning/PROJECT.md (updated ${timestamp})
**Core value:** ${context.description || projectName}

## Current Position
Phase: 0 of ${phases.length} (Milestone v1.0)
Plan: 0 of TBD in current phase
Status: Initialized
Last activity: ${timestamp} — Project initialized via YOLO mode

Progress: [░░░░░░░░░░] 0%

## Performance Metrics
**Velocity:**
- Total plans completed: 0
- Average duration: N/A

**By Phase:**
| Phase | Plans | Status |
|-------|-------|--------|

## Accumulated Context

### Key Decisions (recent)
${context.decisions.map(d => `- [YOLO init] ${d.question}: ${d.answer} [AUTO | confidence: ${d.confidence}]`).join('\n')}

### Pending Todos
- [ ] [v1.0] Begin Phase 1 planning

### Blockers
None.

## Session Continuity
Last session: ${timestamp}
Stopped at: Project initialization complete
Resume file: None
Next step: Run \`/sn:phase-plan 1\` to start planning the first phase.
`;

  filesToWrite.push({ path: join(cwd, '.planning', 'STATE.md'), content: stateMd });

  // g. Write .specnode/config.json
  const configJson = JSON.stringify({
    model_profile: 'balanced',
    skip_research: false,
    auto_commit: true,
    peer_review: {
      enabled: true,
      max_rounds: 3,
      critic_model: null,
    },
    mcp_servers: {},
    context_compression: {
      enabled: true,
      vector_store_path: '.specnode/vector/',
    },
  }, null, 2) + '\n';

  filesToWrite.push({ path: join(cwd, '.specnode', 'config.json'), content: configJson });

  // c. Write PROJECT.md — LAST (guard file)
  const decisionLog = context.decisions
    .map(d => `- **${d.question}**: ${d.answer}\n  Sources: ${d.sources.join(', ')} | [AUTO | confidence: ${d.confidence}] | ${d.rationale}`)
    .join('\n');

  const projectMd = `# ${projectName}
> Mode: YOLO (autonomous)
> Confidence: ${highCount}H / ${mediumCount}M / ${lowCount}L
> Created: ${timestamp}
> Last updated: ${timestamp}
> Status: ACTIVE
> Produced by: sn:project:new --yolo

## Project Identity
${context.description || `A project named ${projectName}.`}

## Problem Statement
${context.description || `${projectName} addresses a development need. Further details should be added after manual review.`}

## Core Value Proposition
This project exists because ${context.description ? context.description.split('.')[0].toLowerCase() : `${projectName} fills a development need`}.

## Architecture Overview
${context.directoryPatterns.length > 0
    ? `The project follows a ${context.directoryPatterns.includes('src') ? 'source-separated' : 'flat'} directory structure with: ${context.directoryPatterns.join(', ')}.`
    : 'Architecture details to be determined after initial setup.'}

## Tech Stack
| Category | Technology | Version | Why |
|----------|-----------|---------|-----|
| Language | ${context.techStack.language} | ${context.manifest ? String((context.manifest as Record<string, unknown>).devDependencies && typeof (context.manifest as Record<string, unknown>).devDependencies === 'object' ? ((context.manifest as Record<string, unknown>).devDependencies as Record<string, unknown>).typescript || 'latest' : 'latest') : 'latest'} | Primary development language |
| Runtime | ${context.techStack.runtime} | — | Execution environment |
| Framework | ${context.techStack.framework} | — | Core framework |
| Build Tool | ${context.techStack.buildTool} | — | Build and compilation |
| Test Framework | ${context.techStack.testFramework} | — | Testing |
| Linter | ${context.techStack.linter} | — | Code quality |
| Package Manager | ${context.techStack.packageManager} | — | Dependency management |

## Constraints
- C-01: All auto-answers tagged with confidence levels for traceability. Rationale: YOLO initialization is approximate — human review of LOW confidence decisions is expected.
- C-02: Existing codebase patterns must be preserved. Rationale: YOLO mode initializes around existing code, not replacing it.
- C-03: Generated artifacts follow LOCKED SpecNode templates. Rationale: Downstream commands expect consistent format.

## Success Metrics
- SM-01: All 5+ artifacts generated successfully. Measured by: file existence check.
- SM-02: No LOW confidence decisions left unreviewed after first planning session. Measured by: manual review checklist.
- SM-03: Downstream commands (sn phase plan, sn phase discuss) work correctly with generated artifacts. Measured by: successful command execution.

## Scope Boundaries
- No interactive prompts in YOLO mode — all decisions are automatic
- No deep research (4-agent swarm) — uses lightweight single-pass scan
- No external API calls — all context from local filesystem

## Decision Log
${decisionLog}
`;

  filesToWrite.push({ path: join(cwd, '.planning', 'PROJECT.md'), content: projectMd });

  // i. Atomic write guard — write all files, PROJECT.md last
  try {
    for (const file of filesToWrite) {
      mkdirSync(join(file.path, '..'), { recursive: true });
      writeFileSync(file.path, file.content, 'utf-8');
    }
  } catch (err: unknown) {
    // Clean up: remove partially written files
    for (const file of filesToWrite) {
      try {
        if (existsSync(file.path)) {
          rmSync(file.path);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
    const message = err instanceof Error ? err.message : String(err);
    console.log(chalk.red(`YOLO init failed: ${message}`));
    console.log(chalk.yellow('Partial artifacts cleaned up. Safe to retry.'));
    return;
  }

  // j. StateManager integration
  try {
    const dbPath = join(cwd, '.specnode', 'state.db');
    const sm = new StateManager(dbPath);
    sm.initialize();
    sm.createProject(projectName);
    sm.close();
  } catch (err: unknown) {
    // Non-fatal: log warning but don't fail the YOLO init
    const message = err instanceof Error ? err.message : String(err);
    console.log(chalk.yellow(`Warning: Could not initialize state database: ${message}`));
    console.log(chalk.yellow('Run `sn project init` to set up the database manually.'));
  }

  // k. Output summary
  console.log(chalk.green(`\n## Project Initialized: ${projectName}\n`));
  console.log(`Created:`);
  console.log(`  - .planning/PROJECT.md — project context`);
  console.log(`  - .planning/REQUIREMENTS.md — milestone 1 requirements (${reqEntries.length} must-have, ${niceToHave.length} nice-to-have)`);
  console.log(`  - .planning/ROADMAP.md — ${phases.length} phases planned`);
  console.log(`  - .planning/STATE.md — project state tracker`);
  console.log(`  - .planning/research/SUMMARY.md — lightweight research summary`);
  console.log(`  - .specnode/config.json — default settings`);
  console.log('');
  console.log(chalk.cyan(`Confidence: ${highCount}H / ${mediumCount}M / ${lowCount}L decisions`));
  if (lowCount > 0) {
    console.log(chalk.yellow(`WARNING: ${lowCount} decision(s) need human review. See decision log in PROJECT.md.`));
  }
  console.log('');
  console.log(chalk.dim(`→ Run \`/sn:phase-plan 1\` to start planning the first phase.`));
}

// ---------------------------------------------------------------------------
// registerNew
// ---------------------------------------------------------------------------

export function registerNew(projectCmd: Command): void {
  projectCmd
    .command('new')
    .description('Create a new project with deep context gathering')
    .argument('[name]', 'Project name (auto-detected if not provided)')
    .option('--yolo', 'Non-interactive mode — auto-answers from repo context')
    .action(async (name?: string, options?: { yolo?: boolean }) => {
      const planningDir = join(process.cwd(), '.planning');
      const projectMdPath = join(planningDir, 'PROJECT.md');

      // 1. Existing project guard
      if (existsSync(projectMdPath)) {
        if (options?.yolo) {
          console.log(chalk.red('Project already initialized. YOLO mode cannot reinitialize.'));
          console.log(chalk.yellow('Use `sn project new` interactively or `sn milestone new --yolo`.'));
          return;
        }
        // Interactive mode
        console.log(chalk.yellow('Project already initialized. Found `.planning/PROJECT.md`.'));
        console.log(chalk.yellow('Run this command via the spec agent for interactive reinitialize options.'));
        return;
      }

      // 2. Project name detection
      let projectName = name;
      if (!projectName) {
        projectName = detectProjectName(process.cwd());
      }

      // 3. YOLO path
      if (options?.yolo) {
        await runYoloInit(projectName, process.cwd());
        return;
      }

      // 4. Interactive path
      console.log(chalk.yellow(`sn project new — interactive mode.`));
      console.log(chalk.yellow(`Run via the spec agent: /sn:project-new ${projectName || ''}`));
    });
}
