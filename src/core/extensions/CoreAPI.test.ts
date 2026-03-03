import { describe, it, expect, beforeEach } from 'vitest';
import { CoreAPI } from './CoreAPI.js';
import { ExtensionRegistry } from './ExtensionRegistry.js';
import { ModuleRegistry } from './ModuleRegistry.js';

describe('CoreAPI', () => {
  let extensionRegistry: ExtensionRegistry;
  let moduleRegistry: ModuleRegistry;
  let coreAPI: CoreAPI;

  beforeEach(() => {
    ExtensionRegistry.resetInstance();
    ModuleRegistry.resetInstance();
    extensionRegistry = ExtensionRegistry.getInstance();
    moduleRegistry = ModuleRegistry.getInstance();
    coreAPI = new CoreAPI(extensionRegistry, moduleRegistry);
  });

  it('registerCommands delegates to ExtensionRegistry', () => {
    coreAPI.registerCommands({ commandsDir: '/mod/commands' });
    expect(extensionRegistry.getCommandPaths()).toHaveLength(1);
  });

  it('registerSkills delegates to ExtensionRegistry', () => {
    coreAPI.registerSkills({ skillsDir: '/mod/skills' });
    expect(extensionRegistry.getSkillPaths()).toHaveLength(1);
  });

  it('registerAgents delegates to ExtensionRegistry', () => {
    coreAPI.registerAgents({ agentsDir: '/mod/agents' });
    expect(extensionRegistry.getAgentPaths()).toHaveLength(1);
  });

  it('hasModule delegates to ModuleRegistry', () => {
    moduleRegistry.register({
      name: 'shopify',
      displayName: 'Shopify',
      version: '0.1.0',
      tier: 'business',
      status: 'loaded',
      registeredCommands: 0,
      registeredSkills: 0,
      registeredAgents: 0,
    });
    expect(coreAPI.hasModule('shopify')).toBe(true);
    expect(coreAPI.hasModule('nonexistent')).toBe(false);
  });

  it('uses singletons when no constructor args provided', () => {
    const defaultAPI = new CoreAPI();
    defaultAPI.registerCommands({ commandsDir: '/singleton/test' });
    expect(ExtensionRegistry.getInstance().getCommandPaths()).toHaveLength(1);
  });
});
