import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { pathToFileURL } from 'url';
import type { TierLevel, ModuleInfo, ModuleLoadResult, SpecnodeMetadata, ICoreAPI } from './types.js';
import { TierManager } from './TierManager.js';
import { ModuleRegistry } from './ModuleRegistry.js';
import { CoreAPI } from './CoreAPI.js';
import { ExtensionRegistry } from './ExtensionRegistry.js';

/**
 * Discovers and loads modules from packages/modules/{name}/.
 * Scans one level deep, validates package.json metadata, checks tier,
 * and calls each module's register(coreAPI) function.
 * Load failures are isolated -- one broken module does not affect others.
 */
export class ModuleLoader {
  private readonly monorepoRoot: string;
  private readonly tierManager: TierManager;
  private readonly moduleRegistry: ModuleRegistry;
  private readonly extensionRegistry: ExtensionRegistry;

  constructor(
    monorepoRoot: string = process.cwd(),
    tierManager?: TierManager,
    moduleRegistry?: ModuleRegistry,
    extensionRegistry?: ExtensionRegistry,
  ) {
    this.monorepoRoot = monorepoRoot;
    this.tierManager = tierManager ?? new TierManager();
    this.moduleRegistry = moduleRegistry ?? ModuleRegistry.getInstance();
    this.extensionRegistry = extensionRegistry ?? ExtensionRegistry.getInstance();
  }

  /**
   * Discover and load all modules. Returns results for each discovered module.
   * Modules are loaded sequentially in alphabetical order for deterministic behavior.
   */
  async loadAll(): Promise<ModuleLoadResult[]> {
    const modulesDir = join(this.monorepoRoot, 'packages', 'modules');
    if (!existsSync(modulesDir)) {
      return [];
    }

    // Discover module directories (one level deep, alphabetically sorted)
    let dirs: string[];
    try {
      dirs = readdirSync(modulesDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name)
        .sort();
    } catch {
      return [];
    }

    const results: ModuleLoadResult[] = [];

    for (const dirName of dirs) {
      const moduleDir = join(modulesDir, dirName);
      const pkgPath = join(moduleDir, 'package.json');

      // Skip directories without package.json
      if (!existsSync(pkgPath)) {
        continue;
      }

      let pkgJson: { name?: string; version?: string; specnode?: SpecnodeMetadata };
      try {
        pkgJson = JSON.parse(readFileSync(pkgPath, 'utf-8'));
      } catch {
        const result: ModuleLoadResult = {
          name: dirName,
          displayName: dirName,
          version: '0.0.0',
          tier: 'enterprise',
          status: 'error',
          error: 'Failed to parse package.json',
        };
        this.registerResult(result, 0, 0, 0);
        results.push(result);
        continue;
      }

      // Must have specnode.module === true
      if (!pkgJson.specnode?.module) {
        continue;
      }

      const tier: TierLevel = this.validateTier(pkgJson.specnode?.tier) ?? 'enterprise';
      const displayName = pkgJson.specnode?.displayName ?? dirName;
      const version = pkgJson.version ?? '0.0.0';

      // Check tier access
      if (!this.tierManager.isModuleAllowed(tier)) {
        const result: ModuleLoadResult = {
          name: dirName,
          displayName,
          version,
          tier,
          status: 'tier_restricted',
        };
        this.registerResult(result, 0, 0, 0);
        results.push(result);
        continue;
      }

      // Attempt to load and register the module
      const result = await this.loadModule(dirName, moduleDir, displayName, version, tier);
      results.push(result);
    }

    return results;
  }

  private async loadModule(
    name: string,
    moduleDir: string,
    displayName: string,
    version: string,
    tier: TierLevel,
  ): Promise<ModuleLoadResult> {
    // [H:38-2] Entry point search: only check compiled JS outputs (dist/index.js)
    // and root index.js. Do NOT check src/index.js — that would be raw TypeScript
    // which is not importable at runtime. Phase 39 modules must compile to dist/.
    const entryPoints = [
      join(moduleDir, 'dist', 'index.js'),
      join(moduleDir, 'index.js'),
    ];

    const entryPoint = entryPoints.find(ep => existsSync(ep));
    if (!entryPoint) {
      // No entry point yet — this is expected for Phase 38 (modules are scaffolds).
      // Not an error; they just have no code to register.
      const result: ModuleLoadResult = {
        name,
        displayName,
        version,
        tier,
        status: 'error',
        error: 'No entry point found (expected dist/index.js or index.js)',
      };
      this.registerResult(result, 0, 0, 0);
      return result;
    }

    // Snapshot registered paths before module registers, to count new registrations
    const cmdsBefore = this.extensionRegistry.getCommandPaths().length;
    const skillsBefore = this.extensionRegistry.getSkillPaths().length;
    const agentsBefore = this.extensionRegistry.getAgentPaths().length;

    try {
      const coreAPI: ICoreAPI = new CoreAPI(this.extensionRegistry, this.moduleRegistry);
      const moduleExports = await import(pathToFileURL(entryPoint).href);

      if (typeof moduleExports.register !== 'function') {
        const result: ModuleLoadResult = {
          name,
          displayName,
          version,
          tier,
          status: 'error',
          error: 'Module does not export a register() function',
        };
        this.registerResult(result, 0, 0, 0);
        return result;
      }

      await moduleExports.register(coreAPI);

      const cmdsAfter = this.extensionRegistry.getCommandPaths().length;
      const skillsAfter = this.extensionRegistry.getSkillPaths().length;
      const agentsAfter = this.extensionRegistry.getAgentPaths().length;

      const result: ModuleLoadResult = {
        name,
        displayName,
        version,
        tier,
        status: 'loaded',
      };
      this.registerResult(
        result,
        cmdsAfter - cmdsBefore,
        skillsAfter - skillsBefore,
        agentsAfter - agentsBefore,
      );
      return result;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error(`[specnode] Module ${name} failed to load: ${errorMsg}. Skipping.`);
      const result: ModuleLoadResult = {
        name,
        displayName,
        version,
        tier,
        status: 'error',
        error: errorMsg,
      };
      this.registerResult(result, 0, 0, 0);
      return result;
    }
  }

  private registerResult(
    result: ModuleLoadResult,
    registeredCommands: number,
    registeredSkills: number,
    registeredAgents: number,
  ): void {
    const info: ModuleInfo = {
      ...result,
      registeredCommands,
      registeredSkills,
      registeredAgents,
    };
    this.moduleRegistry.register(info);
  }

  private validateTier(tier: unknown): TierLevel | undefined {
    const valid: TierLevel[] = ['free', 'pro', 'business', 'enterprise'];
    if (typeof tier === 'string' && valid.includes(tier as TierLevel)) {
      return tier as TierLevel;
    }
    return undefined;
  }
}
