import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import { FeatureInventoryParser } from './FeatureInventoryParser.js';

vi.mock('node:fs');

describe('FeatureInventoryParser', () => {
  const projectRoot = '/test/project';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fs.existsSync).mockReturnValue(true);
  });

  describe('parseFeatureGuidelines', () => {
    it('parses shipped features from the shipped section table schema', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Shipped Features (1-60)

### Phase 1: Foundation

| # | Feature | Requirement | Status | Tier |
|---|---------|-------------|--------|------|
| 1 | Global CLI | CORE-01 | Shipped v1.0 | Public |
| 2 | Project init | CORE-02 | Shipped v2.0 | Public |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records).toHaveLength(2);
      expect(records[0]).toMatchObject({
        number: 1,
        name: 'Global CLI',
        requirement: 'CORE-01',
        status: 'shipped',
        shippedVersion: 'v1.0',
        tier: 'public',
        category: 'Phase 1: Foundation',
      });
      expect(records[1].shippedVersion).toBe('v2.0');
    });

    it('parses planned features from the planned section table schema', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Planned Features (61-94)

### v3.0 — Fractal Pipeline

| # | Feature | Slug | Tier | Status | Rationale |
|---|---------|------|------|--------|-----------|
| 61 | Fractal pipeline | fractal-pipeline | Pro | Planned | Core orchestration. |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({
        number: 61,
        name: 'Fractal pipeline',
        slug: 'fractal-pipeline',
        tier: 'pro',
        status: 'planned',
        rationale: 'Core orchestration.',
        category: 'v3.0 \u2014 Fractal Pipeline',
      });
    });

    it('handles both shipped and planned sections in one file', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Shipped Features

### Phase 1

| # | Feature | Requirement | Status | Tier |
|---|---------|-------------|--------|------|
| 1 | CLI | CORE-01 | Shipped v1.0 | Public |

## Planned Features

### v3.0

| # | Feature | Slug | Tier | Status | Rationale |
|---|---------|------|------|--------|-----------|
| 61 | Pipeline | pipe | Pro | Planned | Good. |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records).toHaveLength(2);
      expect(records[0].status).toBe('shipped');
      expect(records[1].status).toBe('planned');
    });

    it('skips separator rows and header rows', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Shipped Features

### Phase 1

| # | Feature | Requirement | Status | Tier |
|---|---------|-------------|--------|------|
| 1 | CLI | CORE-01 | Shipped v1.0 | Public |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records).toHaveLength(1);
      expect(records[0].number).toBe(1);
    });

    it('handles bold markdown in tier column', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Planned Features

### v2.1

| # | Feature | Slug | Tier | Status | Rationale |
|---|---------|------|------|--------|-----------|
| 82 | Todo engine | todo-assessment | **Public** | Planned | Good. |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records[0].tier).toBe('public');
    });

    it('handles feature number ranges with en-dash like 69\u201371', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Planned Features

### v3.0

| # | Feature | Slug | Tier | Status | Rationale |
|---|---------|------|------|--------|-----------|
| 69\u201371 | Shadow execution | shadow-execution | Pro | Planned | Parallel repair. |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records).toHaveLength(1);
      expect(records[0].number).toBe(69);
    });

    it('handles feature number ranges with ASCII hyphen like 69-71', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Planned Features

### v3.0

| # | Feature | Slug | Tier | Status | Rationale |
|---|---------|------|------|--------|-----------|
| 69-71 | Shadow execution | shadow-execution | Pro | Planned | Parallel repair. |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records).toHaveLength(1);
      expect(records[0].number).toBe(69);
    });

    it('throws when FEATURE-GUIDELINES.md is missing', () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);
      const parser = new FeatureInventoryParser(projectRoot);

      expect(() => parser.parseFeatureGuidelines()).toThrow('FEATURE-GUIDELINES.md not found');
    });

    it('tracks section headers as category', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Shipped Features

### Phase 1: Foundation

| # | Feature | Requirement | Status | Tier |
|---|---------|-------------|--------|------|
| 1 | CLI | CORE-01 | Shipped v1.0 | Public |

### Phase 2: Connectivity

| # | Feature | Requirement | Status | Tier |
|---|---------|-------------|--------|------|
| 6 | Provider | ROUTE-01 | Shipped v1.0 | Public |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records[0].category).toBe('Phase 1: Foundation');
      expect(records[1].category).toBe('Phase 2: Connectivity');
    });

    it('uses substring matching for section detection, not exact equality', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Shipped Features (1-60) — All Public

### Phase 1: Foundation (CORE-01 → CORE-05)

| # | Feature | Requirement | Status | Tier |
|---|---------|-------------|--------|------|
| 1 | CLI | CORE-01 | Shipped v1.0 | Public |
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const records = parser.parseFeatureGuidelines();

      expect(records).toHaveLength(1);
      expect(records[0].status).toBe('shipped');
    });
  });

  describe('parseTodoFiles', () => {
    it('parses todo frontmatter with all fields', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(fs.readdirSync).mockReturnValue(['85-todo.md'] as any);
      vi.mocked(fs.readFileSync).mockReturnValue(`---
feature: 85
title: "Feature Wishlist"
tier: public
priority: high
slug: wishlist-basic
files:
  - src/core/analysis/types.ts
  - src/core/analysis/Parser.ts
---

## Problem
Some problem.
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const todos = parser.parseTodoFiles();

      expect(todos).toHaveLength(1);
      expect(todos[0]).toMatchObject({
        featureNumber: 85,
        title: 'Feature Wishlist',
        tier: 'public',
        priority: 'high',
        slug: 'wishlist-basic',
        files: ['src/core/analysis/types.ts', 'src/core/analysis/Parser.ts'],
      });
    });

    it('uses default values for missing optional fields', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(fs.readdirSync).mockReturnValue(['85-todo.md'] as any);
      vi.mocked(fs.readFileSync).mockReturnValue(`---
feature: 85
title: "Feature Wishlist"
---

Content.
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const todos = parser.parseTodoFiles();

      expect(todos[0].tier).toBe('public');
      expect(todos[0].priority).toBe('medium');
      expect(todos[0].files).toEqual([]);
    });

    it('returns empty array when todos directory does not exist', () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);
      const parser = new FeatureInventoryParser(projectRoot);
      const todos = parser.parseTodoFiles();

      expect(todos).toEqual([]);
    });

    it('skips files without feature field', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(fs.readdirSync).mockReturnValue(['nofeature.md'] as any);
      vi.mocked(fs.readFileSync).mockReturnValue(`---
title: "No feature number"
---

Content.
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const todos = parser.parseTodoFiles();

      expect(todos).toEqual([]);
    });

    it('parses files array from YAML frontmatter', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(fs.readdirSync).mockReturnValue(['85-todo.md'] as any);
      vi.mocked(fs.readFileSync).mockReturnValue(`---
feature: 85
title: "Test"
files:
  - src/a.ts
  - src/b.ts
  - src/c.ts
---

Content.
`);
      const parser = new FeatureInventoryParser(projectRoot);
      const todos = parser.parseTodoFiles();

      expect(todos[0].files).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts']);
    });
  });

  describe('computeCoverageSummary', () => {
    it('computes correct coverage percentages', () => {
      const features = [
        ...Array.from({ length: 6 }, (_, i) => ({ number: i + 1, name: `F${i + 1}`, slug: '', tier: 'public' as const, status: 'shipped' as const, shippedVersion: 'v1.0', requirement: null, rationale: null, category: '', phaseNumber: null })),
        ...Array.from({ length: 4 }, (_, i) => ({ number: i + 7, name: `F${i + 7}`, slug: '', tier: 'public' as const, status: 'planned' as const, shippedVersion: null, requirement: null, rationale: null, category: '', phaseNumber: null })),
      ];
      const parser = new FeatureInventoryParser(projectRoot);
      const summary = parser.computeCoverageSummary(features);

      expect(summary.totalFeatures).toBe(10);
      expect(summary.shippedFeatures).toBe(6);
      expect(summary.plannedFeatures).toBe(4);
      expect(summary.coveragePercent).toBe(60);
    });

    it('groups features by tier correctly', () => {
      const features = [
        { number: 1, name: 'F1', slug: '', tier: 'public' as const, status: 'shipped' as const, shippedVersion: 'v1.0', requirement: null, rationale: null, category: '', phaseNumber: null },
        { number: 2, name: 'F2', slug: '', tier: 'pro' as const, status: 'planned' as const, shippedVersion: null, requirement: null, rationale: null, category: '', phaseNumber: null },
        { number: 3, name: 'F3', slug: '', tier: 'private' as const, status: 'planned' as const, shippedVersion: null, requirement: null, rationale: null, category: '', phaseNumber: null },
      ];
      const parser = new FeatureInventoryParser(projectRoot);
      const summary = parser.computeCoverageSummary(features);

      expect(summary.byTier.public).toEqual({ shipped: 1, planned: 0, total: 1 });
      expect(summary.byTier.pro).toEqual({ shipped: 0, planned: 1, total: 1 });
      expect(summary.byTier.private).toEqual({ shipped: 0, planned: 1, total: 1 });
    });

    it('handles empty feature list', () => {
      const parser = new FeatureInventoryParser(projectRoot);
      const summary = parser.computeCoverageSummary([]);

      expect(summary.totalFeatures).toBe(0);
      expect(summary.coveragePercent).toBe(0);
    });
  });

  describe('crossReference', () => {
    it('warns about planned features without todo files', () => {
      const features = [
        { number: 61, name: 'Pipeline', slug: '', tier: 'pro' as const, status: 'planned' as const, shippedVersion: null, requirement: null, rationale: null, category: '', phaseNumber: null },
      ];
      const parser = new FeatureInventoryParser(projectRoot);
      const warnings = parser.crossReference(features, []);

      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('Feature #61');
      expect(warnings[0]).toContain('no pending todo file');
    });

    it('does NOT warn about shipped features without todo files', () => {
      const features = [
        { number: 1, name: 'CLI', slug: '', tier: 'public' as const, status: 'shipped' as const, shippedVersion: 'v1.0', requirement: null, rationale: null, category: '', phaseNumber: null },
      ];
      const parser = new FeatureInventoryParser(projectRoot);
      const warnings = parser.crossReference(features, []);

      expect(warnings).toHaveLength(0);
    });

    it('warns about todos referencing unknown features', () => {
      const features = [
        { number: 1, name: 'CLI', slug: '', tier: 'public' as const, status: 'shipped' as const, shippedVersion: 'v1.0', requirement: null, rationale: null, category: '', phaseNumber: null },
      ];
      const todos = [
        { featureNumber: 999, title: 'Unknown', tier: 'public' as const, priority: 'medium' as const, slug: '', files: [], filePath: '/test/999.md' },
      ];
      const parser = new FeatureInventoryParser(projectRoot);
      const warnings = parser.crossReference(features, todos);

      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('feature #999');
      expect(warnings[0]).toContain('unknown feature');
    });

    it('returns empty warnings when all planned features match', () => {
      const features = [
        { number: 61, name: 'Pipeline', slug: '', tier: 'pro' as const, status: 'planned' as const, shippedVersion: null, requirement: null, rationale: null, category: '', phaseNumber: null },
      ];
      const todos = [
        { featureNumber: 61, title: 'Pipeline', tier: 'pro' as const, priority: 'high' as const, slug: 'pipe', files: [], filePath: '/test/61.md' },
      ];
      const parser = new FeatureInventoryParser(projectRoot);
      const warnings = parser.crossReference(features, todos);

      expect(warnings).toHaveLength(0);
    });
  });

  describe('enrichWithPhaseAssignments', () => {
    it('corrects stale "Planned" status to "shipped" for completed phases', () => {
      vi.mocked(fs.readFileSync).mockReturnValue(`
## Phases

- [x] **Phase 14: Todo Assessment Engine** -- Quality gate (#82 \`todo-assessment\`) (completed 2026-02-27)
- [ ] **Phase 16: Feature Wishlist** -- Gap reporting (#85 \`wishlist-basic\`)
`);
      const features = [
        { number: 82, name: 'Todo engine', slug: 'todo-assessment', tier: 'public' as const, status: 'planned' as const, shippedVersion: null, requirement: null, rationale: null, category: '', phaseNumber: null },
        { number: 85, name: 'Wishlist', slug: 'wishlist-basic', tier: 'public' as const, status: 'planned' as const, shippedVersion: null, requirement: null, rationale: null, category: '', phaseNumber: null },
      ];
      const parser = new FeatureInventoryParser(projectRoot);
      const enriched = parser.enrichWithPhaseAssignments(features);

      expect(enriched[0].status).toBe('shipped');
      expect(enriched[0].phaseNumber).toBe(14);
      expect(enriched[1].status).toBe('planned');
      expect(enriched[1].phaseNumber).toBe(16);
    });
  });
});
