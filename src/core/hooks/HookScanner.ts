import { existsSync, readdirSync } from 'fs';
import { join, extname } from 'path';
import type { HookScannerOptions, HookFile, HookDefinition } from './types.js';
import { HookRegistry } from './HookRegistry.js';

export class HookScanner {
  private readonly directory: string;

  constructor(opts: HookScannerOptions) {
    this.directory = opts.directory;
  }

  async scan(): Promise<HookFile[]> {
    if (!existsSync(this.directory)) return [];

    const entries = readdirSync(this.directory);
    const hookFiles: HookFile[] = [];

    for (const entry of entries) {
      const ext = extname(entry);
      if (ext !== '.ts' && ext !== '.js') continue;
      if (!entry.endsWith('.hook.ts') && !entry.endsWith('.hook.js')) continue;

      const filePath = join(this.directory, entry);
      try {
        const mod = await import(filePath);
        if (Array.isArray(mod.hooks)) {
          hookFiles.push({
            path: filePath,
            hooks: mod.hooks as HookDefinition[],
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        process.stderr.write(`[HookScanner] Failed to load ${filePath}: ${msg}\n`);
      }
    }

    return hookFiles;
  }

  async scanAndRegister(registry: HookRegistry): Promise<number> {
    const files = await this.scan();
    let count = 0;

    for (const file of files) {
      registry.registerAll(file.hooks, file.path);
      count += file.hooks.length;
    }

    return count;
  }

  getDirectory(): string {
    return this.directory;
  }
}
