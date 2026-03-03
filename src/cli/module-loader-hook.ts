import type { Command } from 'commander';
import { ModuleLoader } from '../core/extensions/ModuleLoader.js';
import { ExtensionRegistry } from '../core/extensions/ExtensionRegistry.js';
import { dynamicCommandLoader } from './loader.js';

/**
 * Hook function called from CLI index.ts after core commands load.
 * Discovers modules, calls register(), then loads module-registered commands.
 *
 * Sequence:
 * 1. ModuleLoader.loadAll() — discovers modules, calls register(coreAPI)
 *    -> modules call coreAPI.registerCommands() which adds paths to ExtensionRegistry
 * 2. dynamicCommandLoader(program, extraDirs) — scans module command directories
 *    -> loads command files from module-registered paths
 */
export async function loadModules(program: Command, monorepoRoot: string = process.cwd()): Promise<void> {
  try {
    const loader = new ModuleLoader(monorepoRoot);
    await loader.loadAll();

    // After modules register their paths, load their commands
    const extraCommandDirs = ExtensionRegistry.getInstance().getCommandPaths();
    if (extraCommandDirs.length > 0) {
      await dynamicCommandLoader(program, extraCommandDirs);
    }
  } catch {
    // Module loading failures are non-fatal — core continues without modules
  }
}
