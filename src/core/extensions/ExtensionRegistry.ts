import { resolve } from 'path';
import type { CommandRegistration, SkillRegistration, AgentRegistration } from './types.js';

/**
 * Singleton registry tracking all paths registered by modules.
 * Follows the ToolRegistry pattern (private static _instance, getInstance, resetInstance).
 * All registrations are idempotent — duplicate paths are silently ignored.
 */
export class ExtensionRegistry {
  private static _instance: ExtensionRegistry | null = null;
  private readonly _commandPaths = new Set<string>();
  private readonly _skillPaths = new Set<string>();
  private readonly _agentPaths = new Set<string>();

  static getInstance(): ExtensionRegistry {
    if (!ExtensionRegistry._instance) {
      ExtensionRegistry._instance = new ExtensionRegistry();
    }
    return ExtensionRegistry._instance;
  }

  static resetInstance(): void {
    ExtensionRegistry._instance = null;
  }

  registerCommands(reg: CommandRegistration): void {
    this._commandPaths.add(resolve(reg.commandsDir));
  }

  registerSkills(reg: SkillRegistration): void {
    this._skillPaths.add(resolve(reg.skillsDir));
  }

  registerAgents(reg: AgentRegistration): void {
    this._agentPaths.add(resolve(reg.agentsDir));
  }

  unregisterCommands(commandsDir: string): void {
    this._commandPaths.delete(resolve(commandsDir));
  }

  unregisterSkills(skillsDir: string): void {
    this._skillPaths.delete(resolve(skillsDir));
  }

  unregisterAgents(agentsDir: string): void {
    this._agentPaths.delete(resolve(agentsDir));
  }

  getCommandPaths(): string[] {
    return Array.from(this._commandPaths);
  }

  getSkillPaths(): string[] {
    return Array.from(this._skillPaths);
  }

  getAgentPaths(): string[] {
    return Array.from(this._agentPaths);
  }
}
