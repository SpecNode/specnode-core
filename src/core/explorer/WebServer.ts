import http from 'node:http';
import type { ProjectSnapshot, RoadmapPhase } from './types.js';
import type { DagNode } from '../StateManager.js';

export class WebServer {
  private server: http.Server | null = null;

  constructor(private snapshot: ProjectSnapshot) {}

  start(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      let attempts = 0;
      const maxAttempts = 5;

      const tryPort = (currentPort: number) => {
        const server = http.createServer((_req, res) => {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(this.generateHtml());
        });

        server.on('error', (err: NodeJS.ErrnoException) => {
          if (err.code === 'EADDRINUSE' && attempts < maxAttempts - 1) {
            attempts++;
            tryPort(currentPort + 1);
          } else {
            reject(new Error(`WebServer: All ports ${port}-${port + maxAttempts - 1} are in use. Specify a different port with --port.`));
          }
        });

        server.listen(currentPort, 'localhost', () => {
          this.server = server;
          const addr = server.address();
          const actualPort = typeof addr === 'object' && addr ? addr.port : currentPort;
          resolve(actualPort);
        });
      };

      tryPort(port);
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => resolve());
      } else {
        resolve();
      }
    });
  }

  generateHtml(): string {
    const s = this.snapshot;
    const projectName = s.project?.name ?? 'SpecNode Project';
    const completedPhases = s.roadmapPhases.filter(p => p.completed).length;
    const totalPhases = s.roadmapPhases.length;

    const phaseDiagram = this.generatePhaseDiagram();

    // Build per-phase DAG sections
    const dagSections = s.phases
      .filter(p => {
        const nodes = s.dagNodes.filter(n => n.phase_id === p.id);
        return nodes.length > 0;
      })
      .map(p => {
        const nodes = s.dagNodes.filter(n => n.phase_id === p.id);
        const dagDiagram = this.generateDagDiagram(p.id, nodes, new Map());
        return `<details class="card">
<summary>${p.name} (${nodes.length} nodes)</summary>
<div class="mermaid-container"><pre class="mermaid">${dagDiagram}</pre></div>
<p class="offline-notice">Diagrams require internet access (Mermaid.js CDN). View raw phase data below.</p>
<pre>${dagDiagram}</pre>
</details>`;
      })
      .join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SpecNode Explorer</title>
<style>
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 1200px; margin: 0 auto; padding: 2rem; background: #1a1a2e; color: #e0e0e0; }
.card { border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.3); padding: 1.5rem; margin-bottom: 1.5rem; background: #16213e; }
.badge-complete { background: #4caf50; color: white; padding: 2px 8px; border-radius: 4px; display: inline-block; }
.badge-pending { background: #ff9800; color: white; padding: 2px 8px; border-radius: 4px; display: inline-block; }
.badge-not-started { background: #9e9e9e; color: white; padding: 2px 8px; border-radius: 4px; display: inline-block; }
.mermaid-container { overflow-x: auto; }
.offline-notice { display: none; color: #ff9800; padding: 1rem; border: 1px solid #ff9800; border-radius: 4px; }
@media (max-width: 768px) { body { padding: 1rem; } .card { padding: 1rem; } }
</style>
</head>
<body>
<h1>${projectName}</h1>
<div class="card">
<h2>Project Overview</h2>
<p>Milestones: ${s.milestones.length}</p>
<p>Phase Progress: ${completedPhases}/${totalPhases} complete</p>
</div>
<div class="card">
<h2>Phase Lifecycle</h2>
<div class="mermaid-container"><pre class="mermaid">${phaseDiagram}</pre></div>
<p class="offline-notice">Diagrams require internet access (Mermaid.js CDN). View raw phase data below.</p>
</div>
${dagSections}
<script type="module" onerror="document.querySelectorAll('.offline-notice').forEach(e => e.style.display='block')">
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
mermaid.initialize({ startOnLoad: true, theme: 'dark' });
</script>
</body>
</html>`;
  }

  generatePhaseDiagram(): string {
    const lines: string[] = ['graph TD'];
    for (const phase of this.snapshot.roadmapPhases) {
      const label = phase.name.replace(/"/g, "'");
      lines.push(`  p${phase.number}["${label}"]`);
      for (const dep of phase.dependsOn) {
        lines.push(`  p${dep} --> p${phase.number}`);
      }
      if (phase.completed) {
        lines.push(`  style p${phase.number} fill:#4caf50`);
      } else if (phase.status.toLowerCase().includes('progress')) {
        lines.push(`  style p${phase.number} fill:#ff9800`);
      } else {
        lines.push(`  style p${phase.number} fill:#e0e0e0`);
      }
    }
    return lines.join('\n');
  }

  generateDagDiagram(phaseId: string, nodes: DagNode[], deps: Map<string, string[]>): string {
    const lines: string[] = ['graph TD'];
    for (const node of nodes) {
      const safeId = node.id.replace(/[^a-zA-Z0-9_]/g, '_');
      const label = node.name.replace(/"/g, "'");
      lines.push(`  ${safeId}["${label}"]`);

      const upstreamIds = deps.get(node.id) || [];
      for (const upId of upstreamIds) {
        const safeUpId = upId.replace(/[^a-zA-Z0-9_]/g, '_');
        lines.push(`  ${safeUpId} --> ${safeId}`);
      }

      let color = '#ff9800'; // pending
      if (node.status === 'success') color = '#4caf50';
      else if (node.status === 'failed') color = '#f44336';
      else if (node.status === 'running') color = '#2196f3';
      lines.push(`  style ${safeId} fill:${color}`);
    }
    return lines.join('\n');
  }
}
