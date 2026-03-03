import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { StateManager } from '../../core/StateManager.js';
import { DataLoader } from '../../core/explorer/DataLoader.js';
import { HealthCalculator } from '../../core/explorer/HealthCalculator.js';
import { WebServer } from '../../core/explorer/WebServer.js';
import { MapperEngine } from '../../core/mapper/MapperEngine.js';
import { renderExplorer } from '../../core/explorer/ui/App.js';

export default function explore(program: Command): void {
  program
    .command('explore')
    .description('Interactive project explorer')
    .option('--web', 'Start web server with Mermaid diagrams')
    .option('--no-ui', 'Output project snapshot as JSON (for CI/piping)')
    .option('--port <number>', 'Web server port (default: 3718)', parseInt, 3718)
    .option('--view <name>', 'Initial view (home|phases|health|tree|activity|roadmap|agents)')
    .option('--phase <number>', 'Jump to phase detail view', parseInt)
    .action(async (options) => {
      await handleExplore(options);
    });
}

async function handleExplore(options: { web?: boolean; ui?: boolean; port?: number; view?: string; phase?: number }): Promise<void> {
  const projectRoot = process.cwd();
  const dbPath = join(projectRoot, '.specnode', 'state.db');

  if (!existsSync(dbPath)) {
    console.error(chalk.red('No SpecNode project found. Run `sn project init` first.'));
    process.exit(1);
  }

  const stateManager = new StateManager(dbPath);
  stateManager.initialize();

  const dataLoader = new DataLoader(stateManager, projectRoot);
  const snapshot = dataLoader.load();

  // Compute health metrics
  snapshot.healthMetrics = HealthCalculator.compute(
    snapshot.phases,
    snapshot.roadmapPhases,
    snapshot.dagNodes,
    null
  );

  // Load node dependencies
  const nodeDependencies = new Map<string, string[]>();
  for (const phase of snapshot.phases) {
    const phaseDeps = stateManager.getNodeDependencies(phase.id);
    for (const [nodeId, deps] of phaseDeps) {
      nodeDependencies.set(nodeId, deps);
    }
  }

  // --no-ui mode
  if (options.ui === false) {
    console.log(JSON.stringify(snapshot, null, 2));
    stateManager.close();
    return;
  }

  // --web mode
  if (options.web) {
    const webServer = new WebServer(snapshot);
    const actualPort = await webServer.start(options.port || 3718);
    console.log(chalk.green(`Web explorer running at http://localhost:${actualPort}.`));
    console.log(chalk.dim('Press Ctrl+C to stop.'));

    const cleanup = async () => {
      await webServer.stop();
      stateManager.close();
      process.exit(0);
    };
    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    return;
  }

  // Default: TUI mode
  const mapperEngine = new MapperEngine(stateManager, projectRoot);

  const instance = renderExplorer({
    snapshot,
    initialView: (options.view as any) || 'home',
    initialPhase: options.phase || null,
    onRefresh: () => {
      const s = dataLoader.refresh();
      s.healthMetrics = HealthCalculator.compute(s.phases, s.roadmapPhases, s.dagNodes, null);
      return s;
    },
    onLoadRepomap: () => dataLoader.loadRepomapEntries(),
    onLoadActivity: () => dataLoader.loadActivityLog(),
    onLoadAgentRuns: () => dataLoader.loadAgentRuns(),
    onLoadSkills: () => dataLoader.loadSkills(),
    nodeDependencies,
  });

  await instance.waitUntilExit();
  stateManager.close();
}
