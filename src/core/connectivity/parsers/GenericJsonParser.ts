import type { ToolCallParser, ParsedToolCall } from './types.js';

// Match JSON code blocks: ```json ... ``` or ``` ... ```
const CODE_BLOCK_REGEX = /```(?:json)?\s*\n?([\s\S]*?)```/g;

export class GenericJsonParser implements ToolCallParser {
  name = 'generic-json';

  canParse(text: string): boolean {
    return text.includes('```') && (
      text.includes('"name"') || text.includes('"function"') || text.includes('"tool"')
    );
  }

  parse(text: string): ParsedToolCall[] {
    const results: ParsedToolCall[] = [];
    CODE_BLOCK_REGEX.lastIndex = 0;

    let match: RegExpExecArray | null;
    while ((match = CODE_BLOCK_REGEX.exec(text)) !== null) {
      const inner = match[1].trim();
      try {
        const parsed = JSON.parse(inner);
        const calls = this._extractCalls(parsed);
        results.push(...calls);
      } catch {
        // Not valid JSON — skip
      }
    }

    return results;
  }

  private _extractCalls(parsed: unknown): ParsedToolCall[] {
    if (Array.isArray(parsed)) {
      return parsed.flatMap(item => this._extractCalls(item));
    }

    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;

      // Direct tool call: { name, arguments }
      if (typeof obj.name === 'string' && obj.arguments) {
        return [{
          name: obj.name,
          arguments: obj.arguments as Record<string, unknown>,
          id: typeof obj.id === 'string' ? obj.id : undefined,
        }];
      }

      // OpenAI-style: { function: { name, arguments } }
      if (obj.function && typeof obj.function === 'object') {
        const fn = obj.function as Record<string, unknown>;
        if (typeof fn.name === 'string') {
          const args = typeof fn.arguments === 'string'
            ? JSON.parse(fn.arguments)
            : fn.arguments ?? {};
          return [{
            name: fn.name,
            arguments: args,
            id: typeof obj.id === 'string' ? obj.id : undefined,
          }];
        }
      }

      // Wrapper: { tool_calls: [...] }
      if (Array.isArray(obj.tool_calls)) {
        return obj.tool_calls.flatMap(item => this._extractCalls(item));
      }
    }

    return [];
  }
}
