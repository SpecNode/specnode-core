/**
 * sn memory — ADR memory management command.
 *
 * Subcommands:
 *   sn memory           — Summary table of active ADRs (default, no args)
 *   sn memory search <query>  — FTS5 BM25 ranked search
 *   sn memory add       — Interactive prompt to create a new ADR
 *
 * Summary table columns:
 *   ID (short), Title, Status, Created, Category
 *
 * Category labels:
 *   [ADR]     — Architectural decisions (status=active|superseded)
 *   [USER]    — User preferences (future)
 *   [CONTEXT] — Transient facts (future)
 *
 * Search highlights matching terms in the output.
 */

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { existsSync } from 'fs';
import { join } from 'path';
import { StateManager } from '../../core/StateManager.js';
import { MemoryManager } from '../../core/memory/MemoryManager.js';
import type { ADR } from '../../core/StateManager.js';
import { readFileSync } from 'fs';
import { relative } from 'path';
import pLimit from 'p-limit';
import { ContentHasher } from '../../core/mapper/ContentHasher.js';
import { EmbeddingManager } from '../../core/memory/EmbeddingManager.js';
import { ContextRetriever } from '../../core/memory/ContextRetriever.js';
import { ConfigManager } from '../../core/connectivity/ConfigManager.js';
import { LLMRouter } from '../../core/connectivity/LLMRouter.js';
import { chunkFile, scanPlanningFiles, scanSourceFiles, classifyFile } from '../../core/memory/ContentChunker.js';
import type { ContentChunk, VectorRecord, ContentType, RetrievalOptions } from '../../core/memory/types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function findDbPath(): string | null {
  const dbPath = join(process.cwd(), '.specnode', 'state.db');
  return existsSync(dbPath) ? dbPath : null;
}

/** Format an ISO date string as a short human-readable date. */
function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toISOString().slice(0, 10); // YYYY-MM-DD
  } catch {
    return iso.slice(0, 10);
  }
}

/** Short ID display (first 8 chars of UUID). */
function shortId(id: string): string {
  return id.slice(0, 8);
}

/**
 * Category label based on ADR status and metadata.
 * [ADR] is the only real category for now.
 * [USER] and [CONTEXT] are reserved for future use.
 */
function categoryLabel(_adr: ADR): string {
  // All ADRs are architectural decisions for now
  return chalk.cyan('[ADR]');
}

/**
 * Highlight query terms within a string.
 * Splits query on whitespace; wraps each found term in chalk.yellow().
 */
function highlightTerms(text: string, query: string): string {
  const terms = query
    .split(/\s+/)
    .filter(t => t.length >= 2)
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); // escape regex

  if (terms.length === 0) return text;

  let result = text;
  for (const term of terms) {
    const re = new RegExp(term, 'gi');
    result = result.replace(re, match => chalk.yellow(match));
  }
  return result;
}

// ---------------------------------------------------------------------------
// Display modes
// ---------------------------------------------------------------------------

/**
 * Display a summary table of ADRs.
 * Default: shows only active ADRs.
 * --all: includes superseded ADRs.
 */
function displaySummaryTable(adrs: ADR[], showAll: boolean): void {
  const filtered = showAll ? adrs : adrs.filter(a => a.status === 'active');

  if (filtered.length === 0) {
    const msg = showAll
      ? 'No ADRs found. Use "sn memory add" to create one.'
      : 'No active ADRs. Use "sn memory add" to create one, or --all to include superseded.';
    console.log(chalk.dim(msg));
    return;
  }

  const table = new Table({
    head: [
      chalk.white.bold('ID'),
      chalk.white.bold('Title'),
      chalk.white.bold('Status'),
      chalk.white.bold('Created'),
      chalk.white.bold('Category'),
    ],
    colWidths: [12, 45, 12, 12, 12],
    wordWrap: true,
    style: { head: [], border: [] },
  });

  for (const adr of filtered) {
    const statusColor = adr.status === 'active'
      ? chalk.green(adr.status)
      : chalk.dim(adr.status);

    table.push([
      shortId(adr.id),
      adr.title,
      statusColor,
      formatDate(adr.created_at),
      categoryLabel(adr),
    ]);
  }

  console.log('');
  console.log(table.toString());
  console.log(chalk.dim(`\n${filtered.length} ADR(s) shown. Use --all to include superseded.`));
}

/**
 * Display FTS5 search results with BM25 ranking and term highlighting.
 */
function displaySearchResults(adrs: ADR[], query: string): void {
  if (adrs.length === 0) {
    console.log(chalk.dim(`No ADRs matched query: "${query}"`));
    return;
  }

  console.log('\n' + chalk.bold(`Search results for "${query}":`));
  console.log(chalk.dim('(Results ordered by BM25 relevance)\n'));

  for (let i = 0; i < adrs.length; i++) {
    const adr = adrs[i];
    const rank = i + 1;

    const statusColor = adr.status === 'active'
      ? chalk.green(`[${adr.status}]`)
      : chalk.dim(`[${adr.status}]`);

    console.log(
      chalk.bold(`${rank}. ${highlightTerms(adr.title, query)}`) +
      `  ${statusColor}  ${categoryLabel(adr)}  ` +
      chalk.dim(`(${shortId(adr.id)})`)
    );

    // Show first 3 lines of content with term highlighting
    const contentPreview = adr.content
      .split('\n')
      .slice(0, 3)
      .join(' ')
      .slice(0, 200);

    if (contentPreview.trim()) {
      console.log(chalk.dim('   ') + highlightTerms(contentPreview, query));
    }

    console.log('');
  }
}

// ---------------------------------------------------------------------------
// Add mode — interactive ADR creation
// ---------------------------------------------------------------------------

async function addADR(memoryManager: MemoryManager): Promise<void> {
  let Input: new (opts: Record<string, unknown>) => { run(): Promise<string> };
  try {
    const mod = await import('enquirer');
    const E = (mod as unknown as Record<string, unknown>);
    const D = (mod.default as unknown as Record<string, unknown>);
    Input = (E['Input'] ?? D['Input']) as typeof Input;
  } catch {
    console.error(chalk.red('Failed to load enquirer. Ensure it is installed: npm install enquirer'));
    process.exit(1);
  }

  console.log('\n' + chalk.bold('Create a new Architectural Decision Record'));
  console.log(chalk.dim('ADRs document significant architectural choices.\n'));

  const titleInput = new Input({
    name: 'title',
    message: 'ADR Title:',
    validate: (v: string) => v.trim().length > 0 || 'Title is required',
  });

  let title: string;
  try {
    title = await titleInput.run();
  } catch {
    console.log(chalk.dim('\nCancelled.'));
    return;
  }

  const contentInput = new Input({
    name: 'content',
    message: 'Decision (brief description):',
    hint: 'Context, Decision, and Consequences will be added as sections',
  });

  let decisionText: string;
  try {
    decisionText = await contentInput.run();
  } catch {
    console.log(chalk.dim('\nCancelled.'));
    return;
  }

  const content =
    `## Context\n\n${decisionText}\n\n` +
    `## Decision\n\n${decisionText}\n\n` +
    `## Consequences\n\n(Document consequences here.)`;

  try {
    const id = await memoryManager.createADR(title, content);
    console.log('\n' + chalk.green.bold(`ADR created: ${shortId(id)}`));
    console.log(chalk.dim(`Title: ${title}`));
    console.log(chalk.dim(`Synced to .specnode/adrs/`));
  } catch (err) {
    console.error(chalk.red(`Failed to create ADR: ${err instanceof Error ? err.message : String(err)}`));
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Command registration
// ---------------------------------------------------------------------------

export default function memory(program: Command): void {
  const memCmd = program
    .command('memory')
    .description('Manage architectural memory (ADRs)');

  // Default: summary table (no subcommand)
  memCmd
    .option('--all', 'Include superseded ADRs in the summary table')
    .action(async (options: { all?: boolean }) => {
      const dbPath = findDbPath();
      if (!dbPath) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        process.exit(1);
      }

      const sm = new StateManager(dbPath);
      sm.initialize();

      const adrsDir = join(process.cwd(), '.specnode', 'adrs');
      const memoryManager = new MemoryManager(sm, adrsDir);

      try {
        await memoryManager.sync();
      } catch {
        // Non-fatal
      }

      // Fetch all ADRs (for --all) or just active
      const db = sm.getDb();
      const allAdrs = db.prepare('SELECT * FROM adrs ORDER BY created_at DESC').all() as ADR[];

      displaySummaryTable(allAdrs, options.all ?? false);
      sm.close();
    });

  // Subcommand: search
  memCmd
    .command('search <query>')
    .description('Search ADRs using FTS5 BM25 full-text ranking')
    .action(async (query: string) => {
      const dbPath = findDbPath();
      if (!dbPath) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        process.exit(1);
      }

      const sm = new StateManager(dbPath);
      sm.initialize();

      const adrsDir = join(process.cwd(), '.specnode', 'adrs');
      const memoryManager = new MemoryManager(sm, adrsDir);

      try {
        await memoryManager.sync();
      } catch {
        // Non-fatal
      }

      try {
        const results = memoryManager.search(query);
        displaySearchResults(results, query);
      } finally {
        sm.close();
      }
    });

  // Subcommand: add
  memCmd
    .command('add')
    .description('Interactively create a new ADR')
    .action(async () => {
      const dbPath = findDbPath();
      if (!dbPath) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        process.exit(1);
      }

      const sm = new StateManager(dbPath);
      sm.initialize();

      const adrsDir = join(process.cwd(), '.specnode', 'adrs');
      const memoryManager = new MemoryManager(sm, adrsDir);

      try {
        await addADR(memoryManager);
      } finally {
        sm.close();
      }
    });

  // Subcommand: index
  memCmd
    .command('index')
    .description('Index planning artifacts and source code into vector database')
    .option('--full', 'Force full re-index (ignore incremental cache)')
    .option('--reindex', 'Drop all vectors and re-index (for dimension changes)')
    .option('--dry-run', 'Show what would be indexed without generating embeddings')
    .action(async (opts: { full?: boolean; reindex?: boolean; dryRun?: boolean }) => {
      const dbPath = findDbPath();
      if (!dbPath) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        return;
      }

      const stateManager = new StateManager(dbPath);
      stateManager.initialize();
      const configManager = new ConfigManager();
      const llmRouter = new LLMRouter({ configManager });
      const vectorDir = join(process.cwd(), '.specnode', 'vectors');
      const embeddingManager = new EmbeddingManager({ vectorDir, stateManager, llmRouter, configManager });
      await embeddingManager.initialize();

      if (opts.reindex) {
        await embeddingManager.dropAllTables();
        // Clear content_chunks
        const allChunks = stateManager.getAllContentChunks();
        for (const chunk of allChunks) {
          stateManager.deleteContentChunksForFile(chunk.source_file);
        }
        await embeddingManager.initialize();
      }

      if (!embeddingManager.isAvailable()) {
        console.error(chalk.red('Semantic memory unavailable. LanceDB binary may be missing.'));
        stateManager.close();
        return;
      }

      // Test embedding (fast-fail)
      try {
        await embeddingManager.embed('SpecNode semantic memory test');
      } catch (error) {
        const config = configManager.getEmbeddingsConfig();
        process.stderr.write(`Error: Embedding provider unavailable.\n\nConfigured: ${config.provider} (${config.model})\nStatus: ${(error as Error).message}\n\nSuggestions:\n  1. Start Ollama: ollama serve\n  2. Pull the model: ollama pull ${config.model}\n  3. Switch to OpenAI: set OPENAI_API_KEY and update specnode.config.json\n  4. Check provider: sn doctor\n`);
        stateManager.close();
        return;
      }

      // Scan files
      const planningDir = join(process.cwd(), '.planning');
      const srcDir = join(process.cwd(), 'packages', 'core', 'src');
      const planningFiles = await scanPlanningFiles(planningDir);
      const sourceFiles = await scanSourceFiles(srcDir);
      console.log(`Scanning: ${planningFiles.length} planning files, ${sourceFiles.length} source files`);

      // Incremental detection
      let skippedCount = 0;
      const changedFiles: Array<{ path: string; content: string; hash: string }> = [];
      const indexHasher = new ContentHasher();
      const allFiles = [...planningFiles, ...sourceFiles];

      for (const filePath of allFiles) {
        let content: string;
        try {
          content = readFileSync(filePath, 'utf-8');
        } catch {
          continue; // TOCTOU: file deleted between scan and read
        }
        const hash = indexHasher.hashSync(content);
        if (!opts.full) {
          const storedHash = stateManager.getContentChunkHash(filePath);
          if (storedHash === hash) {
            skippedCount++;
            continue;
          }
        }
        changedFiles.push({ path: filePath, content, hash });
      }

      // Orphan detection
      const existingChunks = stateManager.getAllContentChunks();
      const currentFilePaths = new Set(allFiles);
      for (const chunk of existingChunks) {
        if (!currentFilePaths.has(chunk.source_file)) {
          await embeddingManager.deleteBySourceFile(chunk.source_file, chunk.content_type as ContentType);
          stateManager.deleteContentChunksForFile(chunk.source_file);
        }
      }

      // Chunking
      const allChunksByType = new Map<ContentType, VectorRecord[]>();
      let totalChunks = 0;

      for (const file of changedFiles) {
        const fileChunks = chunkFile(file.path, file.content);
        totalChunks += fileChunks.length;
        // Group by content_type (will embed later)
        for (const chunk of fileChunks) {
          if (!allChunksByType.has(chunk.content_type)) {
            allChunksByType.set(chunk.content_type, []);
          }
          // Store chunk without vector for now (will add after embedding)
          allChunksByType.get(chunk.content_type)!.push({
            ...chunk,
            vector: [], // placeholder
            created_at: new Date().toISOString(),
          });
        }
      }

      console.log(`Chunked: ${changedFiles.length} files -> ${totalChunks} chunks (${skippedCount} unchanged, skipped)`);

      // Dry-run exit
      if (opts.dryRun) {
        const totalTokens = Array.from(allChunksByType.values()).flat().reduce((s, c) => s + c.token_count, 0);
        console.log(`Dry run: ${totalChunks} chunks, ~${totalTokens} tokens to embed`);
        stateManager.close();
        return;
      }

      // Embedding generation
      const config = configManager.getEmbeddingsConfig();
      console.log(`Embedding: ${config.model} via ${config.provider} (${config.dimensions} dimensions)`);
      const limit = pLimit(config.provider === 'ollama' ? 10 : 5);
      const start = performance.now();
      let done = 0;
      const total = totalChunks;

      const allRecords = Array.from(allChunksByType.values()).flat();
      await Promise.all(
        allRecords.map(record =>
          limit(async () => {
            const vector = await embeddingManager.embed(record.content);
            record.vector = vector;
            done++;
            if (process.stderr.isTTY) {
              process.stderr.write(`\rProgress: ${done}/${total} chunks (${Math.round(done / total * 100)}%)`);
            } else if (done % 100 === 0) {
              process.stderr.write(`Progress: ${done}/${total} chunks\n`);
            }
          })
        )
      );
      if (process.stderr.isTTY) process.stderr.write('\n');

      // Upsert to LanceDB by content type
      let totalVectors = 0;
      for (const [contentType, records] of allChunksByType) {
        const count = await embeddingManager.upsert(contentType, records);
        totalVectors += count;
      }

      // Update metadata per file
      for (const file of changedFiles) {
        const ct = classifyFile(file.path);
        const meta = { id: file.path, source_file: file.path, content_hash: file.hash, content_type: ct, phase_number: 0, milestone: 'current', chunk_count: 1, frozen: false };
        stateManager.upsertContentChunk(meta);
      }

      stateManager.setVectorMetadata('embedding_provider', config.provider);
      stateManager.setVectorMetadata('embedding_model', config.model ?? '');
      stateManager.setVectorMetadata('embedding_dim', String(config.dimensions));
      stateManager.setVectorMetadata('last_index_at', new Date().toISOString());
      stateManager.setVectorMetadata('total_vectors', String(totalVectors));
      const duration = ((performance.now() - start) / 1000).toFixed(1);
      stateManager.setVectorMetadata('index_duration_ms', String(Math.round(performance.now() - start)));

      // Print summary
      const stats = await embeddingManager.getTableStats();
      console.log(`\nIndex complete.`);
      console.log(`  Tables: ${Object.entries(stats).map(([k, v]) => `${k} (${v})`).join(', ')}`);
      console.log(`  Total vectors: ${totalVectors}`);
      console.log(`  Duration: ${duration}s`);
      console.log(`  Storage: .specnode/vectors/`);
      if (Number(duration) > 60) {
        console.log(chalk.yellow(`Note: Indexing took ${duration}s (target: 60s). Performance depends on hardware and embedding provider.`));
      }

      stateManager.close();
    });

  // Subcommand: context
  memCmd
    .command('context <query>')
    .description('Retrieve semantically relevant context for a query')
    .option('--phase <number>', 'Filter results to a specific phase', parseInt)
    .option('--top <number>', 'Number of results to return (default: 10)', parseInt)
    .option('--budget <number>', 'Token budget for results (default: 4000)', parseInt)
    .option('--types <types>', 'Comma-separated content types to search')
    .option('--all', 'Show all results (ignore token budget)')
    .option('--json', 'Output as JSON')
    .action(async (query: string, opts: { phase?: number; top?: number; budget?: number; types?: string; all?: boolean; json?: boolean }) => {
      const dbPath = findDbPath();
      if (!dbPath) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        return;
      }

      const stateManager = new StateManager(dbPath);
      stateManager.initialize();
      const configManager = new ConfigManager();
      const llmRouter = new LLMRouter({ configManager });
      const vectorDir = join(process.cwd(), '.specnode', 'vectors');
      const embeddingManager = new EmbeddingManager({ vectorDir, stateManager, llmRouter, configManager });
      await embeddingManager.initialize();

      const retriever = new ContextRetriever({ embeddingManager });

      const options: RetrievalOptions = {
        topK: opts.top ?? 10,
        tokenBudget: opts.all ? 8000 : (opts.budget ?? 4000),
        contentTypes: opts.types ? opts.types.split(',').map((t: string) => t.trim()) as ContentType[] : undefined,
      };

      let response;
      if (opts.phase) {
        response = await retriever.retrieveForPhase(opts.phase, options);
      } else {
        response = await retriever.retrieve(query, options);
      }

      if (response.results.length === 0) {
        console.log(chalk.dim('No results found. Run `sn memory index` to build the vector index.'));
        stateManager.close();
        return;
      }

      // Staleness check
      const staleness = ContextRetriever.getStalenessInfo(stateManager);
      if (staleness.ageMs > 3600000) {
        const hours = Math.round(staleness.ageMs / 3600000);
        console.log(chalk.yellow(`Index: ${hours}h ago. Run \`sn memory index\` to update.`));
      }

      if (opts.json) {
        console.log(JSON.stringify(response, null, 2));
        stateManager.close();
        return;
      }

      console.log(retriever.formatResults(response));
      stateManager.close();
    });
}
