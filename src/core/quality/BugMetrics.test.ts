import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StateManager } from '../StateManager.js';
import { BugMetrics } from './BugMetrics.js';
import type { BugStats } from './types.js';

let sm: StateManager;

function insertTestBug(id: string, opts: {
  severity?: string;
  category?: string;
  status?: string;
  milestone?: string;
  title?: string;
  description?: string;
} = {}): void {
  sm.insertBug({
    id,
    title: opts.title || `Bug ${id}`,
    severity: (opts.severity || 'major') as any,
    priority: 'high',
    category: (opts.category || 'integration') as any,
    status: (opts.status || 'open') as any,
    source_phase: 10,
    source_criterion: `REQ-${id}`,
    source_file: null,
    affects: [],
    milestone: opts.milestone || 'v2.2',
    description: opts.description || `Description for ${id}`,
    root_cause: null,
    fix_approach: null,
    regression_guard: null,
    created_at: Date.now(),
    updated_at: Date.now(),
  });
}

describe('BugMetrics', () => {
  beforeEach(() => {
    sm = new StateManager(':memory:');
    sm.initialize();
  });

  afterEach(() => {
    sm.close();
  });

  describe('getStats', () => {
    it('returns correct totals', () => {
      insertTestBug('BH-001', { status: 'open' });
      insertTestBug('BH-002', { status: 'resolved' });
      insertTestBug('BH-003', { status: 'wont-fix' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      expect(stats.total).toBe(3);
      expect(stats.open).toBe(1);
      expect(stats.resolved).toBe(1);
      expect(stats.wont_fix).toBe(1);
    });

    it('counts severity distribution', () => {
      insertTestBug('BH-001', { severity: 'critical' });
      insertTestBug('BH-002', { severity: 'major' });
      insertTestBug('BH-003', { severity: 'minor' });
      insertTestBug('BH-004', { severity: 'cosmetic' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      expect(stats.by_severity.critical).toBe(1);
      expect(stats.by_severity.major).toBe(1);
      expect(stats.by_severity.minor).toBe(1);
      expect(stats.by_severity.cosmetic).toBe(1);
    });

    it('counts category distribution', () => {
      insertTestBug('BH-001', { category: 'integration' });
      insertTestBug('BH-002', { category: 'test-gap' });
      insertTestBug('BH-003', { category: 'regression' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      expect(stats.by_category.integration).toBe(1);
      expect(stats.by_category['test-gap']).toBe(1);
      expect(stats.by_category.regression).toBe(1);
    });

    it('groups by milestone', () => {
      insertTestBug('BH-001', { milestone: 'v2.1', status: 'open' });
      insertTestBug('BH-002', { milestone: 'v2.1', status: 'resolved' });
      insertTestBug('BH-003', { milestone: 'v2.2', status: 'open' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      expect(stats.by_milestone['v2.1'].open).toBe(1);
      expect(stats.by_milestone['v2.1'].resolved).toBe(1);
      expect(stats.by_milestone['v2.2'].open).toBe(1);
    });

    it('handles empty database', () => {
      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      expect(stats.total).toBe(0);
      expect(stats.open).toBe(0);
      expect(stats.resolved).toBe(0);
    });

    it('filters by milestone when specified', () => {
      insertTestBug('BH-001', { milestone: 'v2.1' });
      insertTestBug('BH-002', { milestone: 'v2.2' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats('v2.1');
      expect(stats.total).toBe(1);
    });
  });

  describe('renderOverview', () => {
    it('includes severity distribution table', () => {
      insertTestBug('BH-001', { severity: 'critical' });
      insertTestBug('BH-002', { severity: 'major' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderOverview(stats);
      expect(output).toContain('Severity Distribution');
    });

    it('includes category breakdown for non-zero categories', () => {
      insertTestBug('BH-001', { category: 'integration' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderOverview(stats);
      expect(output).toContain('Category Breakdown');
    });

    it('shows correct percentages', () => {
      insertTestBug('BH-001', { severity: 'critical' });
      insertTestBug('BH-002', { severity: 'major' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderOverview(stats);
      expect(output).toContain('50.0%');
    });

    it('handles zero bugs gracefully', () => {
      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderOverview(stats);
      expect(output).toContain('Quality Intelligence');
      expect(output).toContain('Total: 0');
    });

    it('shows open/resolved/wont-fix counts', () => {
      insertTestBug('BH-001', { status: 'open' });
      insertTestBug('BH-002', { status: 'resolved' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderOverview(stats);
      expect(output).toContain('Total: 2');
    });
  });

  describe('renderTrends', () => {
    it('shows improving trend when open bugs decrease', () => {
      insertTestBug('BH-001', { milestone: 'v2.1', status: 'open' });
      insertTestBug('BH-002', { milestone: 'v2.1', status: 'open' });
      insertTestBug('BH-003', { milestone: 'v2.2', status: 'resolved' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderTrends(stats);
      expect(output).toContain('Bug Trends');
    });

    it('shows message for single milestone', () => {
      insertTestBug('BH-001', { milestone: 'v2.2' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderTrends(stats);
      expect(output).toContain('Not enough data');
    });

    it('handles empty data', () => {
      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderTrends(stats);
      expect(output).toContain('Not enough data');
    });

    it('shows table with multiple milestones', () => {
      insertTestBug('BH-001', { milestone: 'v2.1', status: 'open' });
      insertTestBug('BH-002', { milestone: 'v2.2', status: 'open' });

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const output = metrics.renderTrends(stats);
      expect(output).toContain('Bug Trends');
    });
  });

  describe('renderBugList', () => {
    it('renders table with bug data', () => {
      insertTestBug('BH-001', { title: 'First Bug' });
      insertTestBug('BH-002', { title: 'Second Bug' });

      const metrics = new BugMetrics(sm);
      const bugs = sm.listBugs();
      const output = metrics.renderBugList(bugs);
      expect(output).toContain('BH-001');
      expect(output).toContain('BH-002');
    });

    it('truncates long titles', () => {
      insertTestBug('BH-001', { title: 'A'.repeat(100) });

      const metrics = new BugMetrics(sm);
      const bugs = sm.listBugs();
      const output = metrics.renderBugList(bugs);
      expect(output).toContain('...');
    });

    it('shows empty message when no bugs', () => {
      const metrics = new BugMetrics(sm);
      const output = metrics.renderBugList([]);
      expect(output).toContain('No bugs found');
    });

    it('includes severity and category columns', () => {
      insertTestBug('BH-001', { severity: 'critical', category: 'regression' });

      const metrics = new BugMetrics(sm);
      const bugs = sm.listBugs();
      const output = metrics.renderBugList(bugs);
      expect(output).toContain('critical');
      expect(output).toContain('regression');
    });
  });

  describe('renderBugDetail', () => {
    it('shows bug metadata', () => {
      insertTestBug('BH-001', {
        title: 'Detail Bug',
        severity: 'critical',
        category: 'regression',
        milestone: 'v2.2',
      });

      const metrics = new BugMetrics(sm);
      const bug = sm.getBug('BH-001')!;
      const output = metrics.renderBugDetail(bug, []);
      expect(output).toContain('BH-001');
      expect(output).toContain('Detail Bug');
      expect(output).toContain('critical');
      expect(output).toContain('regression');
    });

    it('shows timeline events', () => {
      insertTestBug('BH-001');
      sm.insertBugTimelineEvent('BH-001', 'Created', 'test');

      const metrics = new BugMetrics(sm);
      const bug = sm.getBug('BH-001')!;
      const timeline = sm.getBugTimeline('BH-001');
      const output = metrics.renderBugDetail(bug, timeline);
      expect(output).toContain('Timeline');
      expect(output).toContain('Created');
    });

    it('shows (no description) for empty description', () => {
      sm.insertBug({
        id: 'BH-001', title: 'No Desc', severity: 'minor', priority: 'medium', category: 'integration',
        status: 'open', source_phase: 10, source_criterion: 'REQ-01', source_file: null,
        affects: [], milestone: 'v2.2', description: '', root_cause: null,
        fix_approach: null, regression_guard: null, created_at: Date.now(), updated_at: Date.now(),
      });

      const metrics = new BugMetrics(sm);
      const bug = sm.getBug('BH-001')!;
      const output = metrics.renderBugDetail(bug, []);
      expect(output).toContain('(no description)');
    });

    it('shows root cause when present', () => {
      sm.insertBug({
        id: 'BH-001', title: 'Root', severity: 'minor', priority: 'medium', category: 'integration',
        status: 'open', source_phase: 10, source_criterion: 'REQ-01', source_file: null,
        affects: [], milestone: 'v2.2', description: 'desc', root_cause: 'The cause was X',
        fix_approach: null, regression_guard: null, created_at: Date.now(), updated_at: Date.now(),
      });

      const metrics = new BugMetrics(sm);
      const bug = sm.getBug('BH-001')!;
      const output = metrics.renderBugDetail(bug, []);
      expect(output).toContain('Root Cause');
      expect(output).toContain('The cause was X');
    });
  });

  describe('renderSearchResults', () => {
    it('renders search results table', () => {
      insertTestBug('BH-001', { title: 'Search Target' });

      const metrics = new BugMetrics(sm);
      const bugs = sm.listBugs();
      const output = metrics.renderSearchResults(bugs, 'Search');
      expect(output).toContain('BH-001');
    });

    it('shows empty message when no matches', () => {
      const metrics = new BugMetrics(sm);
      const output = metrics.renderSearchResults([], 'nomatch');
      expect(output).toContain('No bugs matching');
    });

    it('handles regex-special characters in query', () => {
      insertTestBug('BH-001', { title: 'Bug (special)' });

      const metrics = new BugMetrics(sm);
      const bugs = sm.listBugs();
      // Should not throw
      const output = metrics.renderSearchResults(bugs, '(special)');
      expect(output).toContain('BH-001');
    });
  });

  describe('renderJson', () => {
    it('returns valid JSON', () => {
      insertTestBug('BH-001');

      const metrics = new BugMetrics(sm);
      const stats = metrics.getStats();
      const json = metrics.renderJson(stats);
      const parsed = JSON.parse(json);
      expect(parsed.total).toBe(1);
    });
  });
});
