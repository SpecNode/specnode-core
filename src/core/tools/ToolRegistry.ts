import type { ToolHandler, ToolExecutionContext, ToolExecutionResult, RegisteredTool, ToolSource } from './types.js';

export class ToolRegistry {
  private static _instance: ToolRegistry | null = null;
  private readonly _tools = new Map<string, RegisteredTool>();

  static getInstance(): ToolRegistry {
    if (!ToolRegistry._instance) {
      ToolRegistry._instance = new ToolRegistry();
    }
    return ToolRegistry._instance;
  }

  static resetInstance(): void {
    ToolRegistry._instance = null;
  }

  register(handler: ToolHandler, source: ToolSource = 'native'): void {
    const name = handler.definition.name;
    if (this._tools.has(name)) {
      throw new Error(`[ToolRegistry] Tool "${name}" is already registered.`);
    }
    this._tools.set(name, {
      handler,
      source,
      registeredAt: new Date().toISOString(),
    });
  }

  unregister(name: string): boolean {
    return this._tools.delete(name);
  }

  get(name: string): RegisteredTool | undefined {
    return this._tools.get(name);
  }

  has(name: string): boolean {
    return this._tools.has(name);
  }

  getAvailable(categories?: string[]): RegisteredTool[] {
    const all = Array.from(this._tools.values());
    const filtered = categories
      ? all.filter(t => categories.includes(t.handler.definition.category))
      : all;

    return filtered.filter(t => {
      if (t.handler.availabilityCheck) {
        return t.handler.availabilityCheck();
      }
      return true;
    });
  }

  getAll(): RegisteredTool[] {
    return Array.from(this._tools.values());
  }

  async execute(name: string, input: Record<string, unknown>, ctx?: ToolExecutionContext): Promise<ToolExecutionResult> {
    const registered = this._tools.get(name);
    if (!registered) {
      return {
        success: false,
        output: null,
        error: `Tool "${name}" not found in registry.`,
        durationMs: 0,
      };
    }

    if (registered.handler.availabilityCheck && !registered.handler.availabilityCheck()) {
      return {
        success: false,
        output: null,
        error: `Tool "${name}" is not currently available.`,
        durationMs: 0,
      };
    }

    const start = performance.now();
    try {
      const result = await registered.handler.execute(input, ctx);
      return result;
    } catch (err) {
      const durationMs = Math.round(performance.now() - start);
      return {
        success: false,
        output: null,
        error: err instanceof Error ? err.message : String(err),
        durationMs,
      };
    }
  }

  getNames(): string[] {
    return Array.from(this._tools.keys());
  }

  getBySource(source: ToolSource): RegisteredTool[] {
    return Array.from(this._tools.values()).filter(t => t.source === source);
  }

  clear(): void {
    this._tools.clear();
  }

  get size(): number {
    return this._tools.size;
  }
}
