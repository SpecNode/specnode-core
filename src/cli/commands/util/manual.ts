import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { StateManager } from '../../../core/StateManager.js';
import { MapperEngine } from '../../../core/mapper/MapperEngine.js';
import { ManualGenerator } from '../../../core/docs/ManualGenerator.js';
import { DriftDetector } from '../../../core/docs/DriftDetector.js';
import { LLMRouter } from '../../../core/connectivity/LLMRouter.js';

export function registerManual(utilCmd: Command): void {
  const manualCmd = utilCmd
    .command('manual')
    .description('Generate and check code-coupled documentation');

  manualCmd
    .command('generate')
    .description('Generate code-coupled documentation from codebase analysis')
    .option('--output <path>', 'Output file path (default: MANUAL.md)')
    .option('--fresh', 'Skip cache, full regeneration')
    .option('--preview', 'Show outline only without writing')
    .option('--no-llm', 'Generate structure only, skip LLM descriptions')
    .action(async (options) => {
      try {
        const projectRoot = process.cwd();
        const specnodeDir = path.join(projectRoot, '.specnode');
        if (!fs.existsSync(specnodeDir)) {
          console.error(chalk.red('Not a SpecNode project. Run "sn project init" first.'));
          process.exit(1);
        }

        const stateManager = new StateManager(path.join(projectRoot, '.specnode', 'state.db'));
        stateManager.initialize();
        const mapperEngine = new MapperEngine(stateManager, projectRoot);

        let llmRouter: LLMRouter | null = null;
        if (options.llm !== false) {
          try {
            llmRouter = new LLMRouter();
          } catch {
            // LLM unavailable — will use fallback descriptions
          }
        }

        const generator = new ManualGenerator(stateManager, mapperEngine, llmRouter, projectRoot);
        console.log(chalk.dim('Scanning codebase...'));
        const result = await generator.generate({
          outputPath: options.output,
          fresh: options.fresh,
          preview: options.preview,
          noLlm: !options.llm,
        });

        stateManager.close();

        if (result.preview) {
          console.log(result.preview);
          return;
        }

        console.log(chalk.green('Manual generated successfully!'));
        console.log(`  Output: ${result.outputPath}`);
        console.log(`  Modules: ${result.modulesDocumented}`);
        console.log(`  Updated: ${result.modulesUpdated}`);
        console.log(`  LLM descriptions: ${result.llmDescriptionsGenerated} new, ${result.llmDescriptionsCached} cached, ${result.llmDescriptionsFallback} fallback`);
        console.log(`  Duration: ${(result.durationMs / 1000).toFixed(1)}s`);
      } catch (error: any) {
        console.error(chalk.red('Manual generation failed:'), error.message);
        process.exit(1);
      }
    });

  manualCmd
    .command('check')
    .description('Check for documentation drift from code changes')
    .action(async () => {
      try {
        const projectRoot = process.cwd();
        const specnodeDir = path.join(projectRoot, '.specnode');
        if (!fs.existsSync(specnodeDir)) {
          console.error(chalk.red('Not a SpecNode project. Run "sn project init" first.'));
          process.exit(1);
        }

        const stateManager = new StateManager(path.join(projectRoot, '.specnode', 'state.db'));
        stateManager.initialize();
        const mapperEngine = new MapperEngine(stateManager, projectRoot);
        await mapperEngine.sync();
        const entries = mapperEngine.getEntries();
        const driftDetector = new DriftDetector(stateManager, projectRoot);
        const drift = driftDetector.detect(entries);
        stateManager.close();

        if (!drift.hasDrift) {
          console.log(chalk.green('No documentation drift detected.'));
          process.exit(0);
        }

        console.log(chalk.yellow('Documentation drift detected:'));
        for (const module of drift.modules) {
          console.log(`  ${chalk.dim(module.category)} ${module.modulePath} — ${module.details}`);
        }
        console.log(`\n${drift.summary}`);
        console.log(chalk.dim('Run "sn util manual generate" to update documentation.'));
        process.exit(1);
      } catch (error: any) {
        console.error(chalk.red('Drift check failed:'), error.message);
        process.exit(1);
      }
    });

  manualCmd
    .command('hook')
    .description('Install post-commit hook for automatic doc regeneration')
    .action(async () => {
      try {
        const projectRoot = process.cwd();
        const specnodeDir = path.join(projectRoot, '.specnode');
        if (!fs.existsSync(specnodeDir)) {
          console.error(chalk.red('Not a SpecNode project. Run "sn project init" first.'));
          process.exit(1);
        }

        const gitDir = path.join(projectRoot, '.git');
        if (!fs.existsSync(gitDir)) {
          console.error(chalk.red('Not a git repository. Initialize git first.'));
          process.exit(1);
        }

        const hooksDir = path.join(gitDir, 'hooks');
        if (!fs.existsSync(hooksDir)) {
          fs.mkdirSync(hooksDir, { recursive: true });
        }

        const hookPath = path.join(hooksDir, 'post-commit');
        const hookContent = `#!/bin/sh
# SpecNode: Auto-regenerate documentation on commit
# Installed by: sn util manual hook
# To remove: delete this file or remove the sn-manual section
# NOTE: Using --no-llm for fast background execution without network dependency.

# Get changed TypeScript files
CHANGED_TS=$(git diff HEAD~1 --name-only --diff-filter=ACMR -- '*.ts' '*.tsx' 2>/dev/null)

if [ -n "$CHANGED_TS" ]; then
  LOCKFILE=".specnode/manual-hook.lock"
  # Skip if another hook instance is running
  if [ -f "$LOCKFILE" ]; then
    echo "[sn-manual] Skipping — previous generation still running"
    exit 0
  fi
  echo "[sn-manual] Regenerating docs for changed files..."
  touch "$LOCKFILE"
  (sn util manual generate --no-llm > .specnode/manual-hook.log 2>&1; rm -f "$LOCKFILE") &
fi
`;

        if (fs.existsSync(hookPath)) {
          const existing = fs.readFileSync(hookPath, 'utf-8');
          if (existing.includes('sn-manual')) {
            console.log(chalk.yellow('Hook already installed.'));
            return;
          }
          // Append to existing hook
          fs.appendFileSync(hookPath, '\n\n# --- sn-manual ---\n' + hookContent);
        } else {
          fs.writeFileSync(hookPath, hookContent);
        }

        try {
          fs.chmodSync(hookPath, '755');
        } catch {
          // chmod may be a no-op on Windows
        }

        console.log(chalk.green('Post-commit hook installed at .git/hooks/post-commit'));
        console.log(chalk.dim('Documentation will be regenerated automatically on each commit.'));
      } catch (error: any) {
        console.error(chalk.red('Hook installation failed:'), error.message);
        process.exit(1);
      }
    });
}
