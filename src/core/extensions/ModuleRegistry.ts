import type { ModuleInfo, TierLevel } from './types.js';

/**
 * Tracks metadata for all discovered modules.
 * Singleton with resetInstance() for test isolation.
 * Stores module info for loaded, errored, and tier-restricted modules.
 */
export class ModuleRegistry {
  private static _instance: ModuleRegistry | null = null;
  private readonly _modules = new Map<string, ModuleInfo>();

  static getInstance(): ModuleRegistry {
    if (!ModuleRegistry._instance) {
      ModuleRegistry._instance = new ModuleRegistry();
    }
    return ModuleRegistry._instance;
  }

  static resetInstance(): void {
    ModuleRegistry._instance = null;
  }

  /**
   * Register a module's metadata. Overwrites if already registered
   * (supports re-registration on retry).
   */
  register(info: ModuleInfo): void {
    this._modules.set(info.name, info);
  }

  /**
   * Returns all registered modules as a shallow-cloned array.
   * Prevents consumers from mutating the internal registry.
   */
  getModules(): ModuleInfo[] {
    return Array.from(this._modules.values()).map(m => ({ ...m }));
  }

  /**
   * Returns modules filtered by tier level.
   */
  getModulesByTier(tier: TierLevel): ModuleInfo[] {
    return this.getModules().filter(m => m.tier === tier);
  }

  /**
   * Check if a module with the given name is loaded (status === 'loaded').
   */
  hasModule(name: string): boolean {
    const mod = this._modules.get(name);
    return mod !== undefined && mod.status === 'loaded';
  }

  /**
   * Get a single module's info by name. Returns undefined if not found.
   */
  getModule(name: string): ModuleInfo | undefined {
    const mod = this._modules.get(name);
    return mod ? { ...mod } : undefined;
  }
}
