import * as fs from 'node:fs';
import * as path from 'node:path';
import type { StateManager } from '../StateManager.js';
import type { MapperEngine } from '../mapper/MapperEngine.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { RepomapEntry, SymbolInfo } from '../mapper/types.js';
import { DriftDetector } from './DriftDetector.js';
import { DiagramGenerator } from './DiagramGenerator.js';

export interface ManualGeneratorOptions {
  outputPath?: string;
  fresh?: boolean;
  preview?: boolean;
  noLlm?: boolean;
  incremental?: boolean;
}

export interface GenerationResult {
  outputPath: string;
  modulesDocumented: number;
  modulesUpdated: number;
  llmDescriptionsGenerated: number;
  llmDescriptionsCached: number;
  llmDescriptionsFallback: number;
  diagramsGenerated: number;
  durationMs: number;
  preview?: string;
}

export class ManualGenerator {
  private stateManager: StateManager;
  private mapperEngine: MapperEngine;
  private llmRouter: LLMRouter | null;
  private projectRoot: string;
  private driftDetector: DriftDetector;
  private diagramGenerator: DiagramGenerator;

  constructor(
    stateManager: StateManager,
    mapperEngine: MapperEngine,
    llmRouter: LLMRouter | null,
    projectRoot: string
  ) {
    this.stateManager = stateManager;
    this.mapperEngine = mapperEngine;
    this.llmRouter = llmRouter;
    this.projectRoot = projectRoot;
    this.driftDetector = new DriftDetector(stateManager, projectRoot);
    this.diagramGenerator = new DiagramGenerator();
  }

  async generate(options: ManualGeneratorOptions = {}): Promise<GenerationResult> {
    const startTime = Date.now();
    const outputPath = options.outputPath || path.join(this.projectRoot, 'MANUAL.md');
    const incremental = options.fresh ? false : (options.incremental !== false);

    await this.mapperEngine.sync();
    const entries = this.mapperEngine.getEntries();

    if (options.preview) {
      const preview = this.generatePreview(entries);
      return {
        outputPath,
        modulesDocumented: entries.length,
        modulesUpdated: 0,
        llmDescriptionsGenerated: 0,
        llmDescriptionsCached: 0,
        llmDescriptionsFallback: 0,
        diagramsGenerated: 0,
        durationMs: Date.now() - startTime,
        preview,
      };
    }

    let result: GenerationResult;
    if (incremental && fs.existsSync(outputPath)) {
      result = await this.generateIncremental(entries, outputPath, options);
    } else {
      result = await this.generateFull(entries, outputPath, options);
    }

    this.driftDetector.recordGeneration(entries);
    this.driftDetector.clearDeletedModules(entries);

    result.durationMs = Date.now() - startTime;
    return result;
  }

  private generatePreview(entries: RepomapEntry[]): string {
    const groups = this.groupByDirectory(entries);
    const lines: string[] = ['MANUAL.md Preview\n'];
    for (const [dir, dirEntries] of groups) {
      const totalSymbols = dirEntries.reduce((sum, e) => sum + e.symbols.length, 0);
      lines.push(`  ${dir}/ (${dirEntries.length} modules, ${totalSymbols} symbols)`);
      for (const entry of dirEntries) {
        const name = path.basename(entry.relativePath, path.extname(entry.relativePath));
        const mainKind = entry.symbols[0]?.kind || 'module';
        lines.push(`    ${name} (${mainKind}) — ${entry.symbols.length} symbol${entry.symbols.length !== 1 ? 's' : ''}`);
      }
    }
    return lines.join('\n');
  }

  private async generateFull(
    entries: RepomapEntry[],
    outputPath: string,
    options: ManualGeneratorOptions
  ): Promise<GenerationResult> {
    const groups = this.groupByDirectory(entries);
    const descriptionMap = await this.generateDescriptionsBatched(entries, options);

    let llmGenerated = 0;
    let llmCached = 0;
    let llmFallback = 0;
    for (const desc of descriptionMap.values()) {
      if (desc.source === 'llm') {
        // Check if it came from cache or fresh generation
        llmGenerated++;
      } else {
        llmFallback++;
      }
    }

    const projectDirName = path.basename(this.projectRoot);
    const timestamp = new Date().toISOString();
    const parts: string[] = [];

    // Header
    parts.push(`# ${projectDirName} — Code Manual\n\n> Generated: ${timestamp}\n> Modules: ${entries.length}\n`);

    // Table of Contents
    parts.push('## Table of Contents\n');
    for (const [dir] of groups) {
      parts.push(this.generateTocEntry(dir));
    }
    parts.push('');

    // Architecture diagrams
    const diagrams = this.diagramGenerator.generateAllDiagrams(entries, this.projectRoot);
    let diagramCount = 0;
    if (diagrams) {
      parts.push('## Architecture\n\n' + diagrams + '\n');
      diagramCount = (diagrams.match(/```mermaid/g) || []).length;
    }

    // Module sections
    for (const [dir, dirEntries] of groups) {
      parts.push(`## ${dir}\n`);
      for (const entry of dirEntries) {
        const desc = descriptionMap.get(entry.relativePath) || { text: this.generateFallbackDescription(entry), source: 'fallback' as const };
        parts.push(this.generateModuleSection(entry, desc));
      }
    }

    const content = parts.join('\n');
    fs.writeFileSync(outputPath, content, 'utf-8');

    return {
      outputPath,
      modulesDocumented: entries.length,
      modulesUpdated: entries.length,
      llmDescriptionsGenerated: llmGenerated,
      llmDescriptionsCached: llmCached,
      llmDescriptionsFallback: llmFallback,
      diagramsGenerated: diagramCount,
      durationMs: 0,
    };
  }

  private async generateIncremental(
    entries: RepomapEntry[],
    outputPath: string,
    options: ManualGeneratorOptions
  ): Promise<GenerationResult> {
    const existingContent = fs.readFileSync(outputPath, 'utf-8');
    const sectionRegex = /<!-- section:(.+?) -->([\s\S]*?)<!-- \/section:\1 -->/g;
    const existingSections = new Map<string, string>();
    let match;
    while ((match = sectionRegex.exec(existingContent)) !== null) {
      existingSections.set(match[1], match[0]);
    }

    const drift = this.driftDetector.detect(entries);
    const driftedPaths = new Set(drift.modules.map(m => m.modulePath));
    const deletedPaths = new Set(
      drift.modules.filter(m => m.category === 'deleted').map(m => m.modulePath)
    );

    // Determine which entries need new descriptions
    const entriesToUpdate = entries.filter(e => driftedPaths.has(e.relativePath));
    const descriptionMap = entriesToUpdate.length > 0
      ? await this.generateDescriptionsBatched(entriesToUpdate, options)
      : new Map<string, { text: string; source: 'llm' | 'fallback' }>();

    let modulesUpdated = 0;
    let llmGenerated = 0;
    let llmFallback = 0;

    // Rebuild full document
    const groups = this.groupByDirectory(entries);
    const projectDirName = path.basename(this.projectRoot);
    const timestamp = new Date().toISOString();
    const parts: string[] = [];

    parts.push(`# ${projectDirName} — Code Manual\n\n> Generated: ${timestamp}\n> Modules: ${entries.length}\n`);

    parts.push('## Table of Contents\n');
    for (const [dir] of groups) {
      parts.push(this.generateTocEntry(dir));
    }
    parts.push('');

    // Regenerate diagrams if any module changed
    const diagrams = this.diagramGenerator.generateAllDiagrams(entries, this.projectRoot);
    let diagramCount = 0;
    if (diagrams) {
      parts.push('## Architecture\n\n' + diagrams + '\n');
      diagramCount = (diagrams.match(/```mermaid/g) || []).length;
    }

    for (const [dir, dirEntries] of groups) {
      parts.push(`## ${dir}\n`);
      for (const entry of dirEntries) {
        if (driftedPaths.has(entry.relativePath)) {
          // Regenerate section
          const desc = descriptionMap.get(entry.relativePath) || { text: this.generateFallbackDescription(entry), source: 'fallback' as const };
          parts.push(this.generateModuleSection(entry, desc));
          modulesUpdated++;
          if (desc.source === 'llm') llmGenerated++;
          else llmFallback++;
        } else if (existingSections.has(entry.relativePath)) {
          // Preserve existing section
          parts.push(existingSections.get(entry.relativePath)!);
        } else {
          // New entry not in drift (shouldn't happen, but handle gracefully)
          const desc = { text: this.generateFallbackDescription(entry), source: 'fallback' as const };
          parts.push(this.generateModuleSection(entry, desc));
          modulesUpdated++;
          llmFallback++;
        }
      }
    }

    const content = parts.join('\n');
    fs.writeFileSync(outputPath, content, 'utf-8');

    return {
      outputPath,
      modulesDocumented: entries.length,
      modulesUpdated,
      llmDescriptionsGenerated: llmGenerated,
      llmDescriptionsCached: 0,
      llmDescriptionsFallback: llmFallback,
      diagramsGenerated: diagramCount,
      durationMs: 0,
    };
  }

  private generateModuleSection(entry: RepomapEntry, description: { text: string; source: 'llm' | 'fallback' }): string {
    const moduleName = path.basename(entry.relativePath, path.extname(entry.relativePath));
    const sanitizedText = this.sanitizeSectionContent(description.text);

    const symbolRows = entry.symbols.map(s => `| ${s.name} | ${s.kind} |`).join('\n');
    const symbolTable = entry.symbols.length > 0
      ? `**Exports:**\n\n| Symbol | Kind |\n|--------|------|\n${symbolRows}\n`
      : '**Exports:** None\n';

    const importNames = entry.imports
      .map(imp => path.basename(imp, path.extname(imp)))
      .filter(Boolean);
    const deps = importNames.length > 0 ? importNames.join(', ') : 'None';

    return `<!-- section:${entry.relativePath} -->\n### ${moduleName}\n\n${sanitizedText}\n<!-- generated: ${description.source} -->\n\n${symbolTable}\n**Dependencies:**\n${deps}\n\n<!-- /section:${entry.relativePath} -->`;
  }

  private sanitizeSectionContent(content: string): string {
    return content.replace(/<!--/g, '<!- -').replace(/-->/g, '- ->');
  }

  private generateTocEntry(dirGroup: string): string {
    const anchor = dirGroup.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
    return `- [${dirGroup}](#${anchor})`;
  }

  private async generateDescription(entry: RepomapEntry): Promise<{ text: string; source: 'llm' | 'fallback' }> {
    // Check cache
    const cached = this.stateManager.getModuleDescription(entry.relativePath);
    if (cached && cached.content_hash === entry.hash) {
      return { text: cached.description_text, source: 'llm' };
    }

    if (!this.llmRouter) {
      return { text: this.generateFallbackDescription(entry), source: 'fallback' };
    }

    try {
      const symbolList = entry.symbols.map(s => `${s.name} (${s.kind})`).join(', ');
      const importList = entry.imports.map(i => path.relative(this.projectRoot, i)).join(', ');

      let header = '';
      try {
        header = fs.readFileSync(entry.path, 'utf-8').split('\n').slice(0, 20).join('\n');
      } catch {
        // File may have been deleted since last sync
      }

      const systemPrompt = 'You are a technical documentation writer. Generate a concise 1-2 sentence description of the following TypeScript module based on its exports and dependencies. Be specific about what the module does, not generic.';
      const userPrompt = `Module: ${entry.relativePath}\n\nExported symbols:\n${symbolList}\n\nImports from:\n${importList}\n\nFirst 20 lines of file:\n${header}`;

      const response = await this.llmRouter.execute(1, userPrompt, {
        systemPrompt,
        maxOutputTokens: 512,
        temperature: 0.3,
      });

      this.stateManager.saveModuleDescription(entry.relativePath, entry.hash, response.text);
      return { text: response.text, source: 'llm' };
    } catch {
      return { text: this.generateFallbackDescription(entry), source: 'fallback' };
    }
  }

  private async generateDescriptionsBatched(
    entries: RepomapEntry[],
    options?: ManualGeneratorOptions
  ): Promise<Map<string, { text: string; source: 'llm' | 'fallback' }>> {
    const result = new Map<string, { text: string; source: 'llm' | 'fallback' }>();
    const uncached: RepomapEntry[] = [];

    for (const entry of entries) {
      const cached = this.stateManager.getModuleDescription(entry.relativePath);
      if (cached && cached.content_hash === entry.hash && !options?.fresh) {
        result.set(entry.relativePath, { text: cached.description_text, source: 'llm' });
      } else {
        uncached.push(entry);
      }
    }

    if (!this.llmRouter || options?.noLlm || uncached.length === 0) {
      for (const entry of uncached) {
        result.set(entry.relativePath, { text: this.generateFallbackDescription(entry), source: 'fallback' });
      }
      return result;
    }

    // Batch uncached in groups of 5
    for (let i = 0; i < uncached.length; i += 5) {
      const batch = uncached.slice(i, i + 5);
      try {
        const systemPrompt = `You are a technical documentation writer. For each TypeScript module below, generate a concise 1-2 sentence description based on its exports and dependencies. Be specific about what the module does.

Output each description wrapped in XML tags:
<module path="src/core/Foo.ts">
Description here.
</module>`;

        const moduleBlocks = batch.map(entry => {
          const symbolList = entry.symbols.map(s => `${s.name} (${s.kind})`).join(', ');
          const importList = entry.imports.map(imp => path.relative(this.projectRoot, imp)).join(', ') || 'None';
          return `---\nModule: ${entry.relativePath}\nExports: ${symbolList}\nImports: ${importList}`;
        }).join('\n');

        const userPrompt = `Generate descriptions for these modules:\n\n${moduleBlocks}`;
        const response = await this.llmRouter.execute(1, userPrompt, {
          systemPrompt,
          maxOutputTokens: 1024,
          temperature: 0.3,
        });

        const parsed = this.parseBatchResponse(response.text);

        for (const entry of batch) {
          const description = parsed.get(entry.relativePath);
          if (description) {
            this.stateManager.saveModuleDescription(entry.relativePath, entry.hash, description);
            result.set(entry.relativePath, { text: description, source: 'llm' });
          } else {
            // Module not found in batch response — try individual call
            const individual = await this.generateDescription(entry);
            result.set(entry.relativePath, individual);
          }
        }
      } catch {
        // Batch failed — fall back to individual calls
        for (const entry of batch) {
          try {
            const individual = await this.generateDescription(entry);
            result.set(entry.relativePath, individual);
          } catch {
            result.set(entry.relativePath, { text: this.generateFallbackDescription(entry), source: 'fallback' });
          }
        }
      }
    }

    return result;
  }

  private parseBatchResponse(response: string): Map<string, string> {
    const result = new Map<string, string>();
    const regex = /<module\s+path="([^"]+)">([\s\S]*?)<\/module>/g;
    let match;
    while ((match = regex.exec(response)) !== null) {
      const [, modulePath, description] = match;
      result.set(modulePath.trim(), description.trim());
    }
    return result;
  }

  private groupByDirectory(entries: RepomapEntry[]): Map<string, RepomapEntry[]> {
    const groups = new Map<string, RepomapEntry[]>();
    for (const entry of entries) {
      const dir = path.dirname(entry.relativePath).replace(/\\/g, '/');
      if (!groups.has(dir)) groups.set(dir, []);
      groups.get(dir)!.push(entry);
    }

    // Sort groups alphabetically
    const sorted = new Map([...groups.entries()].sort(([a], [b]) => a.localeCompare(b)));

    // Sort entries within each group by connectivityScore descending
    for (const [, dirEntries] of sorted) {
      dirEntries.sort((a, b) => b.connectivityScore - a.connectivityScore);
    }

    return sorted;
  }

  private generateFallbackDescription(entry: RepomapEntry): string {
    if (entry.symbols.length === 0) {
      return 'Internal module with no exported symbols.';
    }
    return `Exports ${entry.symbols.length} symbol${entry.symbols.length !== 1 ? 's' : ''}: ${entry.symbols.map(s => s.name + ' (' + s.kind + ')').join(', ')}.`;
  }
}
