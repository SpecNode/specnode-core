import type { ICoreAPI, CommandRegistration, SkillRegistration, AgentRegistration } from './types.js';
import { ExtensionRegistry } from './ExtensionRegistry.js';
import { ModuleRegistry } from './ModuleRegistry.js';

/**
 * The concrete API object passed to module register() functions.
 * Delegates path registration to ExtensionRegistry and module queries to ModuleRegistry.
 * Modules code against the ICoreAPI interface; this class is the internal implementation.
 *
 * [H:38-4] Production code MUST use the default no-arg constructor or pass the
 * singletons explicitly. Constructor injection with non-singleton instances is
 * reserved for unit tests only. Mixing injected and singleton registries in
 * production code would cause state divergence.
 */
export class CoreAPI implements ICoreAPI {
  private readonly extensionRegistry: ExtensionRegistry;
  private readonly moduleRegistry: ModuleRegistry;

  constructor(extensionRegistry?: ExtensionRegistry, moduleRegistry?: ModuleRegistry) {
    this.extensionRegistry = extensionRegistry ?? ExtensionRegistry.getInstance();
    this.moduleRegistry = moduleRegistry ?? ModuleRegistry.getInstance();
  }

  registerCommands(reg: CommandRegistration): void {
    this.extensionRegistry.registerCommands(reg);
  }

  registerSkills(reg: SkillRegistration): void {
    this.extensionRegistry.registerSkills(reg);
  }

  registerAgents(reg: AgentRegistration): void {
    this.extensionRegistry.registerAgents(reg);
  }

  hasModule(name: string): boolean {
    return this.moduleRegistry.hasModule(name);
  }
}
