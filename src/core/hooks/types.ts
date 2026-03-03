export interface HookDefinition {
  event: string;
  name: string;
  priority?: number;
  handler: HookHandler;
}

export type HookHandler = (payload: Record<string, unknown>) => void | Promise<void>;

export interface RegisteredHook {
  event: string;
  name: string;
  priority: number;
  handler: HookHandler;
  source: string;
}

export interface HookScannerOptions {
  directory: string;
}

export interface HookFile {
  path: string;
  hooks: HookDefinition[];
}
