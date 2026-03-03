// src/core/scoring/TodoFileReader.ts — Reads todo files and config for priority scoring

import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import chalk from 'chalk';
import type { TodoScoringInput, PriorityScorerConfig } from './types.js';

export class TodoFileReader {
  constructor(
    private todosDir: string,
    private doneDir: string,
  ) {}

  /**
   * Read all pending todo .md files and parse into TodoScoringInput[].
   * Returns empty array if directory does not exist.
   */
  readPendingTodos(): TodoScoringInput[] {
    if (!existsSync(this.todosDir)) {
      return [];
    }

    const files = readdirSync(this.todosDir).filter((f) => f.endsWith('.md'));
    const results: TodoScoringInput[] = [];

    for (const file of files) {
      const filePath = join(this.todosDir, file);
      const parsed = this._parseTodoFile(filePath);
      if (parsed) {
        results.push(parsed);
      }
    }

    return results;
  }

  /**
   * Get feature numbers from the done directory (graduated todos).
   * Returns empty Set if directory does not exist.
   */
  getGraduatedFeatureNumbers(): Set<number> {
    if (!existsSync(this.doneDir)) {
      return new Set();
    }

    const files = readdirSync(this.doneDir);
    const numbers = new Set<number>();

    for (const file of files) {
      const match = file.match(/^(\d+)-/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num)) {
          numbers.add(num);
        }
      }
    }

    return numbers;
  }

  /**
   * Parse a single todo file into a TodoScoringInput.
   * Returns null if file cannot be read or frontmatter is malformed.
   */
  private _parseTodoFile(filePath: string): TodoScoringInput | null {
    try {
      const content = readFileSync(filePath, 'utf-8');

      // Extract YAML frontmatter
      const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
      if (!fmMatch) {
        return null;
      }

      const fmBlock = fmMatch[1];
      const fmLines = fmBlock.split('\n');

      // Parse frontmatter key-value pairs
      const fm: Record<string, string> = {};
      const filesArray: string[] = [];
      let inFilesList = false;

      for (let i = 0; i < fmLines.length; i++) {
        const line = fmLines[i];

        // Check for multi-line YAML list continuation
        if (inFilesList) {
          const listItemMatch = line.match(/^\s+-\s+(.+)$/);
          if (listItemMatch) {
            filesArray.push(listItemMatch[1].trim());
            continue;
          } else {
            inFilesList = false;
          }
        }

        const kvMatch = line.match(/^(\w+):\s*(.*)$/);
        if (kvMatch) {
          const key = kvMatch[1];
          const value = kvMatch[2].trim();

          if (key === 'files') {
            if (value === '' || value === undefined) {
              // Multi-line YAML list follows
              inFilesList = true;
            } else if (value.startsWith('[')) {
              // Inline array: files: [a.ts, b.ts]
              const stripped = value.replace(/^\[/, '').replace(/\]$/, '');
              for (const item of stripped.split(',')) {
                const trimmed = item.trim();
                if (trimmed) filesArray.push(trimmed);
              }
            } else {
              filesArray.push(value);
            }
          } else {
            fm[key] = value;
          }
        }
      }

      // Extract featureNumber
      const featureNumber = parseInt(fm['feature'], 10);
      if (isNaN(featureNumber)) {
        return null;
      }

      // Extract title (strip surrounding quotes)
      const rawTitle = fm['title'] || '';
      const title = rawTitle.replace(/^["']/, '').replace(/["']$/, '');

      // Extract tier with default
      const tier = (['public', 'pro', 'private'].includes(fm['tier'])
        ? fm['tier']
        : 'public') as 'public' | 'pro' | 'private';

      // Extract priority with default
      const priority = (['high', 'medium', 'low'].includes(fm['priority'])
        ? fm['priority']
        : 'medium') as 'high' | 'medium' | 'low';

      // Extract slug
      const slug = fm['slug'] || '';

      // Extract created date
      let createdDate: Date | null = null;
      if (fm['created']) {
        const parsed = new Date(fm['created']);
        if (!isNaN(parsed.getTime())) {
          createdDate = parsed;
        }
      }

      // Count words in body after closing ---
      const bodyStart = content.indexOf('---', content.indexOf('---') + 3);
      let solutionWordCount = 0;
      if (bodyStart !== -1) {
        const body = content.slice(bodyStart + 3).trim();
        if (body.length > 0) {
          solutionWordCount = body.split(/\s+/).filter((w) => w.length > 0).length;
        }
      }

      return {
        featureNumber,
        title,
        slug,
        tier,
        priority,
        files: filesArray,
        filePath,
        createdDate,
        solutionWordCount,
        hasDependencies: false,
        dependencyPhaseNumbers: [],
        allDependenciesMet: true,
      };
    } catch (e) {
      console.error(
        chalk.yellow(
          `Warning: Could not parse todo file ${filePath}: ${(e as Error).message}`,
        ),
      );
      return null;
    }
  }

  /**
   * Return default PriorityScorerConfig.
   */
  static getDefaultConfig(): PriorityScorerConfig {
    return {
      weights: { impact: 3, effort: 2, readiness: 3, risk: 2 },
      staleDays: 30,
      maxTransitiveDepth: 3,
    };
  }

  /**
   * Load config from a JSON file, merging with defaults.
   * Returns defaults if file is missing or invalid.
   */
  static loadConfig(configPath: string): PriorityScorerConfig {
    const defaults = TodoFileReader.getDefaultConfig();

    try {
      if (!existsSync(configPath)) {
        return defaults;
      }

      const raw = readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(raw);
      const section = parsed.priority_scorer;

      if (!section) {
        return defaults;
      }

      // Merge weights
      const weights = { ...defaults.weights };
      if (section.weights && typeof section.weights === 'object') {
        for (const key of ['impact', 'effort', 'readiness', 'risk'] as const) {
          if (key in section.weights) {
            const val = section.weights[key];
            if (typeof val === 'number' && val > 0) {
              weights[key] = val;
            } else {
              console.error(
                chalk.yellow(
                  `Warning: Invalid priority_scorer.weights.${key} value "${val}", using default ${defaults.weights[key]}`,
                ),
              );
            }
          }
        }
      }

      // Validate staleDays
      let staleDays = defaults.staleDays;
      if ('staleDays' in section) {
        const val = section.staleDays;
        if (typeof val === 'number' && Number.isInteger(val) && val > 0) {
          staleDays = val;
        } else {
          console.error(
            chalk.yellow(
              `Warning: Invalid priority_scorer.staleDays value "${val}", using default ${defaults.staleDays}`,
            ),
          );
        }
      }

      // Validate maxTransitiveDepth
      let maxTransitiveDepth = defaults.maxTransitiveDepth;
      if ('maxTransitiveDepth' in section) {
        const val = section.maxTransitiveDepth;
        if (
          typeof val === 'number' &&
          Number.isInteger(val) &&
          val > 0 &&
          val <= 10
        ) {
          maxTransitiveDepth = val;
        } else {
          console.error(
            chalk.yellow(
              `Warning: Invalid priority_scorer.maxTransitiveDepth value "${val}", using default ${defaults.maxTransitiveDepth}`,
            ),
          );
        }
      }

      return { weights, staleDays, maxTransitiveDepth };
    } catch (e) {
      console.error(
        chalk.yellow(
          `Warning: Could not load priority_scorer config: ${(e as Error).message}. Using defaults.`,
        ),
      );
      return defaults;
    }
  }
}

export default TodoFileReader;
