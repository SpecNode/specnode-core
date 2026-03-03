import { describe, it, expect, afterEach } from 'vitest';
import http from 'node:http';
import { WebServer } from './WebServer.js';
import type { ProjectSnapshot, RoadmapPhase, PhaseInfo } from './types.js';
import type { DagNode } from '../StateManager.js';

function makeSnapshot(overrides: Partial<ProjectSnapshot> = {}): ProjectSnapshot {
  return {
    project: { id: '1', name: 'TestProject', createdAt: '2026-01-01' },
    milestones: [],
    phases: [
      { id: 'p1', milestoneId: 'ms1', name: 'Phase 1', status: 'active', tightnessScore: null, reviewMetadata: null, nodeCount: 2, successCount: 1, failedCount: 0, pendingCount: 1 },
    ],
    dagNodes: [
      { id: 'n1', phase_id: 'p1', name: 'Task 1', status: 'success', retry_count: 0, node_type: 'implementation' } as DagNode,
      { id: 'n2', phase_id: 'p1', name: 'Task 2', status: 'pending', retry_count: 0, node_type: 'test' } as DagNode,
      { id: 'n3', phase_id: 'p1', name: 'Task 3', status: 'failed', retry_count: 1, node_type: 'implementation' } as DagNode,
    ],
    roadmapPhases: [
      { number: 1, name: 'Foundation', completed: true, goal: 'Build', dependsOn: [], featureSlug: '', featureNumber: null, successCriteria: [], milestone: 'v1.0', planCount: '3/3', status: 'Complete' },
      { number: 2, name: 'Connectivity', completed: false, goal: 'Connect', dependsOn: [1], featureSlug: '', featureNumber: null, successCriteria: [], milestone: 'v1.0', planCount: 'TBD', status: 'In progress' },
      { number: 3, name: 'Mapping', completed: false, goal: 'Map', dependsOn: [], featureSlug: '', featureNumber: null, successCriteria: [], milestone: 'v1.0', planCount: 'TBD', status: 'Not started' },
    ],
    healthMetrics: null,
    repomapEntries: null,
    warnings: [],
    loadedAt: Date.now(),
    ...overrides,
  };
}

describe('WebServer', () => {
  let server: WebServer | null = null;

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
  });

  it('generateHtml() produces valid HTML structure', () => {
    server = new WebServer(makeSnapshot());
    const html = server.generateHtml();
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<title>SpecNode Explorer</title>');
    expect(html).toContain('mermaid');
    expect(html).toContain('<pre class="mermaid">');
    expect(html).toContain('offline-notice');
  });

  it('generatePhaseDiagram() produces valid Mermaid syntax', () => {
    server = new WebServer(makeSnapshot());
    const diagram = server.generatePhaseDiagram();
    expect(diagram).toContain('graph TD');
    expect(diagram).toContain('p1["Foundation"]');
    expect(diagram).toContain('p1 --> p2');
    expect(diagram).toContain('fill:#4caf50');
    expect(diagram).toContain('fill:#ff9800');
    expect(diagram).toContain('fill:#e0e0e0');
  });

  it('generateDagDiagram() handles node statuses', () => {
    server = new WebServer(makeSnapshot());
    const nodes: DagNode[] = [
      { id: 'n1', phase_id: 'p1', name: 'Success Node', status: 'success', retry_count: 0, node_type: 'implementation' } as DagNode,
      { id: 'n2', phase_id: 'p1', name: 'Failed Node', status: 'failed', retry_count: 0, node_type: 'test' } as DagNode,
      { id: 'n3', phase_id: 'p1', name: 'Pending Node', status: 'pending', retry_count: 0, node_type: 'implementation' } as DagNode,
      { id: 'n4', phase_id: 'p1', name: 'Running Node', status: 'running', retry_count: 0, node_type: 'implementation' } as DagNode,
    ];
    const deps = new Map([['n2', ['n1']]]);
    const diagram = server.generateDagDiagram('p1', nodes, deps);
    expect(diagram).toContain('graph TD');
    expect(diagram).toContain('fill:#4caf50');
    expect(diagram).toContain('fill:#f44336');
    expect(diagram).toContain('fill:#ff9800');
    expect(diagram).toContain('fill:#2196f3');
    expect(diagram).toContain('n1 --> n2');
  });

  it('start() and stop() lifecycle', async () => {
    server = new WebServer(makeSnapshot());
    const port = await server.start(0);
    expect(port).toBeGreaterThan(0);

    const response = await new Promise<{ status: number; contentType: string }>((resolve, reject) => {
      http.get(`http://localhost:${port}/`, (res) => {
        resolve({ status: res.statusCode ?? 0, contentType: res.headers['content-type'] ?? '' });
        res.resume();
      }).on('error', reject);
    });

    expect(response.status).toBe(200);
    expect(response.contentType).toContain('text/html');

    await server.stop();
    server = null;
  });

  it('generateHtml() includes project name and phase count', () => {
    const snapshot = makeSnapshot({
      project: { id: '1', name: 'TestProject', createdAt: '2026-01-01' },
      roadmapPhases: Array.from({ length: 5 }, (_, i) => ({
        number: i + 1, name: `Phase ${i + 1}`, completed: false, goal: '', dependsOn: [],
        featureSlug: '', featureNumber: null, successCriteria: [], milestone: 'v1.0', planCount: 'TBD', status: 'Not started',
      })),
    });
    server = new WebServer(snapshot);
    const html = server.generateHtml();
    expect(html).toContain('TestProject');
    expect(html).toContain('5');
  });

  it('generateDagDiagram() sanitizes node IDs', () => {
    server = new WebServer(makeSnapshot());
    const nodes: DagNode[] = [
      { id: 'node-with-hyphens', phase_id: 'p1', name: 'Hyphenated Node', status: 'success', retry_count: 0, node_type: 'implementation' } as DagNode,
    ];
    const diagram = server.generateDagDiagram('p1', nodes, new Map());
    expect(diagram).toContain('node_with_hyphens');
    expect(diagram).not.toContain('node-with-hyphens[');
  });
});
