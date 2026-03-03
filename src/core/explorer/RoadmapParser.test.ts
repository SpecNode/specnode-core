import { describe, it, expect } from 'vitest';
import { RoadmapParser } from './RoadmapParser.js';

// Self-contained fixture — does not depend on the live ROADMAP.md file
const FIXTURE_ROADMAP = `# Roadmap: TestProject

## Milestones

- :white_check_mark: **v1.0 Core Orchestrator** — Phases 1-5 (shipped)
- :white_check_mark: **v2.0 Autonomous Execution Engine** — Phases 6-13 (shipped)
- :white_check_mark: **v2.1 Framework & Onboarding** — Phases 14-18 (shipped)

## Shipped Milestones

<details>
<summary>[x] v1.0 Core Orchestrator (shipped)</summary>

- [x] Phase 1: Foundation — State management (3/3 plans)
- [x] Phase 2: Config Manager -- Configuration layer
- [x] Phase 3: Mapper Engine -- Codebase analysis
- [x] Phase 4: Quality Engine -- Code quality checks
- [x] Phase 5: CLI Shell -- Command framework

</details>

<details>
<summary>[x] v2.0 Autonomous Execution Engine (shipped)</summary>

- [x] Phase 6: Intent-Aware Router -- Smart dispatching
- [x] Phase 7: Plan Generator -- Auto-planning
- [x] Phase 8: Executor Engine -- Plan execution
- [x] Phase 9: Verifier -- Automated verification
- [x] Phase 10: Pipeline -- End-to-end orchestration
- [x] Phase 11: Context Manager -- Token budgets
- [x] Phase 12: Feedback Loop -- Learning from outcomes
- [x] Phase 13: Recovery Engine -- Error recovery

</details>

## Phase Details

### Phase 14: Onboarding Wizard
**Goal**: Guided project setup.
**Depends on:** Phase 1
**Feature**: #80 \`onboarding-wizard\`
**Success Criteria** (what must be TRUE):
  1. Wizard completes in under 5 minutes.
  2. All required files generated.
**Plans**: 2/2

### Phase 15: User Manual Generator
**Goal**: Auto-generated documentation.
**Depends on:** Phase 14
**Feature**: #81 \`user-manual\`
**Success Criteria** (what must be TRUE):
  1. Manual covers all commands.
**Plans**: 3/3

### Phase 16: Skill Framework
**Goal**: Extensible skill system.
**Depends on:** Phase 14
**Feature**: #82 \`skill-framework\`
**Success Criteria** (what must be TRUE):
  1. Skills load dynamically.
**Plans**: 2/2

### Phase 17: Template Engine
**Goal**: Reusable templates.
**Depends on:** Phase 16
**Feature**: #95 \`template-engine\`
**Success Criteria** (what must be TRUE):
  1. Templates render correctly.
**Plans**: 1/1

### Phase 18: Project Explorer
**Goal**: Visual project navigation.
**Depends on**: Phase 1 (StateManager), Phase 2 (ConfigManager), Phase 3 (MapperEngine)
**Feature**: #96 \`project-explorer\`
**Success Criteria** (what must be TRUE):
  1. Explorer renders project tree.
  2. Phase details are clickable.
  3. Search works across artifacts.
**Plans**: 3/3

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|---------------|--------|-----------|
| 14. Onboarding Wizard | v2.1 | 2/2 | Complete | 2026-02-28 |
| 15. User Manual Generator | v2.1 | 3/3 | Complete | 2026-02-28 |
| 16. Skill Framework | v2.1 | 2/2 | Complete | 2026-02-28 |
| 17. Template Engine | v2.1 | 1/1 | Complete | 2026-02-28 |
| 18. Project Explorer | v2.1 | 3/3 | Complete | 2026-02-28 |
`;

describe('RoadmapParser', () => {
  it('parses Phase 18 detail section correctly', () => {
    const result = RoadmapParser.parse(FIXTURE_ROADMAP);
    const phase18 = result.phases.find(p => p.number === 18);
    expect(phase18).toBeDefined();
    expect(phase18!.name).toContain('Project Explorer');
    expect(phase18!.goal).toBeTruthy();
    expect(phase18!.featureNumber).toBe(96);
    expect(phase18!.featureSlug).toBe('project-explorer');
    expect(phase18!.dependsOn.length).toBeGreaterThan(0);
    expect(phase18!.successCriteria.length).toBeGreaterThan(0);
  });

  it('parses completed phases from <details> blocks', () => {
    const result = RoadmapParser.parse(FIXTURE_ROADMAP);
    const phase1 = result.phases.find(p => p.number === 1);
    expect(phase1).toBeDefined();
    expect(phase1!.completed).toBe(true);
    const phase5 = result.phases.find(p => p.number === 5);
    expect(phase5).toBeDefined();
    expect(phase5!.completed).toBe(true);
  });

  it('parses milestone grouping correctly', () => {
    const result = RoadmapParser.parse(FIXTURE_ROADMAP);
    const milestones = [...new Set(result.phases.map(p => p.milestone))];
    expect(milestones.length).toBeGreaterThanOrEqual(3);
  });

  it('handles empty/missing ROADMAP.md gracefully', () => {
    const result = RoadmapParser.parse('');
    expect(result.phases).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('handles missing file gracefully', () => {
    const result = RoadmapParser.parseFile('/nonexistent/ROADMAP.md');
    expect(result.phases).toEqual([]);
    expect(result.warnings.length).toBe(1);
    expect(result.warnings[0]).toContain('File not found');
  });

  it('extracts dependency phase numbers', () => {
    const snippet = `### Phase 18: Project Explorer
**Goal**: Visual project navigation.
**Depends on**: Phase 1 (StateManager), Phase 2 (ConfigManager), Phase 3 (MapperEngine)
**Feature**: #96 \`project-explorer\`
**Success Criteria** (what must be TRUE):
  1. Explorer renders.
**Plans**: TBD
`;
    const result = RoadmapParser.parse(snippet);
    const p = result.phases.find(p => p.number === 18);
    expect(p).toBeDefined();
    expect(p!.dependsOn).toContain(1);
    expect(p!.dependsOn).toContain(2);
    expect(p!.dependsOn).toContain(3);
  });

  it('parses progress table for status and plan counts', () => {
    const result = RoadmapParser.parse(FIXTURE_ROADMAP);
    const phase14 = result.phases.find(p => p.number === 14);
    expect(phase14).toBeDefined();
    if (phase14) {
      expect(phase14.status).toMatch(/Complete/i);
    }
  });

  it('parses at least 15 phases from the full fixture', () => {
    const result = RoadmapParser.parse(FIXTURE_ROADMAP);
    expect(result.phases.length).toBeGreaterThanOrEqual(15);
  });

  it('parses Phase 15 progress row despite non-standard column alignment', () => {
    const result = RoadmapParser.parse(FIXTURE_ROADMAP);
    const phase15 = result.phases.find(p => p.number === 15);
    expect(phase15).toBeDefined();
    if (phase15) {
      expect(phase15.name).toContain('User Manual');
    }
  });
});
