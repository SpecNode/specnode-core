import type { ToolCallParser, ParsedToolCall } from './types.js';

const TOOL_CALLS_MARKER = '[TOOL_CALLS]';

export class MistralParser implements ToolCallParser {
  name = 'mistral';

  canParse(text: string): boolean {
    return text.includes(TOOL_CALLS_MARKER);
  }

  parse(text: string): ParsedToolCall[] {
    const idx = text.indexOf(TOOL_CALLS_MARKER);
    if (idx < 0) return [];

    const after = text.slice(idx + TOOL_CALLS_MARKER.length).trim();
    const results: ParsedToolCall[] = [];

    // Mistral format: [TOOL_CALLS] [{"name": "...", "arguments": {...}}, ...]
    try {
      const parsed = JSON.parse(after);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.name === 'string') {
            results.push({
              name: item.name,
              arguments: item.arguments ?? {},
              id: item.id,
            });
          }
        }
      }
    } catch {
      // Try line-by-line JSON objects after the marker
      const lines = after.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('{')) continue;
        try {
          const obj = JSON.parse(trimmed);
          if (obj && typeof obj.name === 'string') {
            results.push({
              name: obj.name,
              arguments: obj.arguments ?? {},
              id: obj.id,
            });
          }
        } catch {
          // Skip malformed lines
        }
      }
    }

    return results;
  }
}
