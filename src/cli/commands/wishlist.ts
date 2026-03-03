/**
 * sn wishlist — Feature wishlist and gap analysis.
 *
 * Subcommands:
 *   sn wishlist              — Full delta report (coverage + gaps + recommendations)
 *   sn wishlist gaps         — Show gap list only (planned features not yet shipped)
 *   sn wishlist suggest      — Show prioritized recommendations only
 *
 * Options:
 *   --tier <tier>            — Filter by tier (public, pro, private)
 *   --sort <field>           — Sort by: priority (default), effort, value, tier
 *   --output <path>          — Write Markdown report to file
 *   --json                   — Output as JSON
 *   --verbose                — Show detailed per-feature breakdown
 *   --narrative              — (future) Include LLM-generated narrative summary
 *   --all                    — Include shipped features in output
 */

import { Command } from 'commander';
import chalk from 'chalk';
import path from 'node:path';
import fs from 'node:fs';
import { FeatureInventoryParser } from '../../core/analysis/FeatureInventoryParser.js';
import { GapScorer } from '../../core/analysis/GapScorer.js';
import { WishlistReporter } from '../../core/analysis/WishlistReporter.js';
import type { WishlistAnalysis, WishlistOptions } from '../../core/analysis/types.js';
import { StateManager } from '../../core/StateManager.js';
import { MapperEngine } from '../../core/mapper/MapperEngine.js';
import type { RepomapEntry } from '../../core/mapper/types.js';

export default function wishlist(program: Command): void {
  const wishlistCmd = program
    .command('wishlist')
    .description('Feature wishlist \u2014 gap analysis and cost-value reporting')
    .option('--tier <tier>', 'Filter by tier (public, pro, private)')
    .option('--sort <field>', 'Sort by: priority (default), effort, value, tier')
    .option('--output <path>', 'Write Markdown report to file')
    .option('--json', 'Output as JSON')
    .option('--verbose', 'Show detailed per-feature breakdown')
    .option('--narrative', 'Include LLM-generated narrative summary (requires configured provider)')
    .option('--all', 'Include shipped features in output')
    .action(async (opts) => { await runWishlist(opts); });

  wishlistCmd
    .command('gaps')
    .description('Show gap list only (planned features not yet shipped)')
    .option('--tier <tier>', 'Filter by tier')
    .option('--sort <field>', 'Sort by field')
    .option('--json', 'Output as JSON')
    .option('--verbose', 'Show detailed breakdown')
    .action(async (opts) => { await runWishlist({ ...opts, _subcommand: 'gaps' }); });

  wishlistCmd
    .command('suggest')
    .description('Show prioritized recommendations only')
    .option('--tier <tier>', 'Filter by tier')
    .option('--json', 'Output as JSON')
    .action(async (opts) => { await runWishlist({ ...opts, _subcommand: 'suggest' }); });
}

async function runWishlist(opts: WishlistOptions & { _subcommand?: string }): Promise<void> {
  const projectRoot = process.cwd();

  // Validate FEATURE-GUIDELINES.md exists
  const guidelinesPath = path.join(projectRoot, '.planning', 'FEATURE-GUIDELINES.md');
  if (!fs.existsSync(guidelinesPath)) {
    console.error(chalk.red('FEATURE-GUIDELINES.md not found. Run from the SpecNode project root.'));
    process.exitCode = 1;
    return;
  }

  // Validate tier option if provided
  if (opts.tier && !['public', 'pro', 'private'].includes(opts.tier)) {
    console.error(chalk.red(`Invalid tier: ${opts.tier}. Must be one of: public, pro, private.`));
    process.exitCode = 1;
    return;
  }

  // Parse feature inventory
  const parser = new FeatureInventoryParser(projectRoot);
  let features = parser.parseFeatureGuidelines();
  const todos = parser.parseTodoFiles();
  const dependencies = parser.parseRoadmapDependencies();
  features = parser.enrichWithPhaseAssignments(features);
  const summary = parser.computeCoverageSummary(features);
  const warnings = [
    ...parser.getWarnings(),
    ...parser.crossReference(features, todos),
  ];

  // Optional: load MapperEngine for enhanced effort estimation
  let repomapEntries: RepomapEntry[] | undefined;
  const dbPath = path.join(projectRoot, '.specnode', 'state.db');
  if (fs.existsSync(dbPath)) {
    try {
      const stateManager = new StateManager(dbPath);
      stateManager.initialize();
      const mapper = new MapperEngine(stateManager, projectRoot);
      if (mapper.getLastSyncAt()) {
        repomapEntries = mapper.getEntries();
      }
    } catch {
      // Graceful degradation — skip repomap-based scoring
      warnings.push('MapperEngine unavailable \u2014 effort estimation based on file counts only.');
    }
  }

  // Score gaps
  const plannedFeatures = features.filter(f => f.status === 'planned');
  const scorer = new GapScorer(repomapEntries);
  const gaps = scorer.scoreGaps(plannedFeatures, todos, dependencies);
  const recommendations = scorer.generateRecommendations(gaps);

  // Build analysis result
  const analysis: WishlistAnalysis = {
    summary,
    gaps,
    recommendations,
    warnings,
    generatedAt: new Date().toISOString(),
  };

  // Create a shallow copy for subcommand filtering to avoid mutating the original
  const reportAnalysis = { ...analysis };

  // Handle subcommand filtering
  if (opts._subcommand === 'gaps') {
    reportAnalysis.recommendations = [];
  } else if (opts._subcommand === 'suggest') {
    reportAnalysis.gaps = [];
  }

  // --narrative: LLM narrative summary deferred to future phase. Flag registered for CLI stability.

  // Report
  const reporter = new WishlistReporter();
  const output = reporter.report(reportAnalysis, opts);
  console.log(output);
}
