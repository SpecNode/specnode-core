#!/usr/bin/env node
import { Command } from 'commander';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';
import { dynamicCommandLoader } from './loader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const packageJson = JSON.parse(
  readFileSync(join(__dirname, '../../package.json'), 'utf8')
);

const program = new Command();

program
  .name('sn')
  .description('SpecNode: Deterministic state engine for complex operations')
  .version(packageJson.version);

// ---------------------------------------------------------------------------
// Passive auto-update: staleness-check pre-hook
//
// Runs before every command EXCEPT 'map' (which does its own sync).
// If .specnode/state.db exists and the last sync was > 15 minutes ago,
// triggers a background-style sync before the primary command executes.
//
// Uses dynamic imports for lazy loading — mapper code is NOT loaded when
// the hook is skipped (no DB, fresh map, or 'map' command itself).
// ---------------------------------------------------------------------------

async function maybeSync(thisCommand: Command, actionCommand: Command): Promise<void> {
  // Skip sync for the 'map' command itself — it always does its own sync
  if (actionCommand.name() === 'map') return;

  const dbPath = join(process.cwd(), '.specnode', 'state.db');
  if (!existsSync(dbPath)) return; // No project initialized

  try {
    const { StateManager } = await import('../core/StateManager.js');
    const { MapperEngine } = await import('../core/mapper/MapperEngine.js');

    const sm = new StateManager(dbPath);
    sm.initialize();

    const engine = new MapperEngine(sm, process.cwd());
    const lastSync = engine.getLastSyncAt();
    const SYNC_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

    if (!lastSync || Date.now() - lastSync > SYNC_INTERVAL_MS) {
      console.log(chalk.dim('Refreshing codebase map...'));
      await engine.sync();
    }

    sm.close();
  } catch {
    // Silently ignore sync failures — do NOT block the primary command
  }
}

// Load commands dynamically
await dynamicCommandLoader(program);

// Discover and load extension modules (non-fatal if none found)
try {
  const { loadModules } = await import('./module-loader-hook.js');
  await loadModules(program);
} catch {
  // Module loading is non-fatal — core continues without modules
}

// Register staleness-check pre-hook AFTER commands are loaded
program.hook('preAction', maybeSync);

program.parse();
