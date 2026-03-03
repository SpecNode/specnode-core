/** Registration descriptor for module command directories */
export interface CommandRegistration {
  commandsDir: string;
  namespace?: string;
}

/** Registration descriptor for module skill directories */
export interface SkillRegistration {
  skillsDir: string;
}

/** Registration descriptor for module agent directories */
export interface AgentRegistration {
  agentsDir: string;
}

/** Tier hierarchy values — ordered from least to most permissive */
export type TierLevel = 'free' | 'pro' | 'business' | 'enterprise';

/** Metadata tracked per discovered module */
export interface ModuleInfo {
  name: string;
  displayName: string;
  version: string;
  tier: TierLevel;
  status: 'loaded' | 'error' | 'tier_restricted';
  error?: string;
  registeredCommands: number;
  registeredSkills: number;
  registeredAgents: number;
}

/** The typed API object passed to module register() functions */
export interface ICoreAPI {
  registerCommands(reg: CommandRegistration): void;
  registerSkills(reg: SkillRegistration): void;
  registerAgents(reg: AgentRegistration): void;
  hasModule(name: string): boolean;
}

/** The specnode field from a module's package.json */
export interface SpecnodeMetadata {
  module: boolean;
  tier?: TierLevel;
  displayName?: string;
}

/** Result of loading a single module */
export interface ModuleLoadResult {
  name: string;
  displayName: string;
  version: string;
  tier: TierLevel;
  status: 'loaded' | 'error' | 'tier_restricted';
  error?: string;
}
