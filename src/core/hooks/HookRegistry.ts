import type { HookDefinition, RegisteredHook, HookHandler } from './types.js';

const DEFAULT_PRIORITY = 100;

export class HookRegistry {
  private readonly hooks = new Map<string, RegisteredHook[]>();

  register(definition: HookDefinition, source = 'manual'): void {
    const registered: RegisteredHook = {
      event: definition.event,
      name: definition.name,
      priority: definition.priority ?? DEFAULT_PRIORITY,
      handler: definition.handler,
      source,
    };

    const existing = this.hooks.get(definition.event) ?? [];
    existing.push(registered);
    existing.sort((a, b) => a.priority - b.priority);
    this.hooks.set(definition.event, existing);
  }

  registerAll(definitions: HookDefinition[], source = 'manual'): void {
    for (const def of definitions) {
      this.register(def, source);
    }
  }

  async emit(event: string, payload: Record<string, unknown> = {}): Promise<void> {
    const handlers = this._getMatchingHooks(event);

    for (const hook of handlers) {
      try {
        await hook.handler(payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        process.stderr.write(`[HookRegistry] Hook "${hook.name}" failed on "${event}": ${msg}\n`);
      }
    }
  }

  getHooks(event: string): RegisteredHook[] {
    return this._getMatchingHooks(event);
  }

  getRegisteredEvents(): string[] {
    return Array.from(this.hooks.keys());
  }

  getAll(): RegisteredHook[] {
    const all: RegisteredHook[] = [];
    for (const hooks of this.hooks.values()) {
      all.push(...hooks);
    }
    return all.sort((a, b) => a.priority - b.priority);
  }

  remove(name: string): boolean {
    let removed = false;
    for (const [event, hooks] of this.hooks) {
      const filtered = hooks.filter(h => h.name !== name);
      if (filtered.length < hooks.length) {
        removed = true;
        if (filtered.length === 0) {
          this.hooks.delete(event);
        } else {
          this.hooks.set(event, filtered);
        }
      }
    }
    return removed;
  }

  clear(): void {
    this.hooks.clear();
  }

  get size(): number {
    let count = 0;
    for (const hooks of this.hooks.values()) {
      count += hooks.length;
    }
    return count;
  }

  private _getMatchingHooks(event: string): RegisteredHook[] {
    const result: RegisteredHook[] = [];

    for (const [pattern, hooks] of this.hooks) {
      if (this._matchesPattern(event, pattern)) {
        result.push(...hooks);
      }
    }

    return result.sort((a, b) => a.priority - b.priority);
  }

  private _matchesPattern(event: string, pattern: string): boolean {
    if (pattern === event) return true;
    if (!pattern.includes('*')) return false;

    // Convert glob pattern to regex: wave:* → ^wave:.*$
    const regexStr = '^' + pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*') + '$';

    return new RegExp(regexStr).test(event);
  }
}
