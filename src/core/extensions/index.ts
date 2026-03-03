// Extension API — public exports for module development
export type {
  CommandRegistration,
  SkillRegistration,
  AgentRegistration,
  TierLevel,
  ModuleInfo,
  ICoreAPI,
  SpecnodeMetadata,
  ModuleLoadResult,
} from './types.js';

export { ExtensionRegistry } from './ExtensionRegistry.js';
export { TierManager } from './TierManager.js';
export { ModuleRegistry } from './ModuleRegistry.js';
export { CoreAPI } from './CoreAPI.js';
