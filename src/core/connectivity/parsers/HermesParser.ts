import type { ToolCallParser, ParsedToolCall } from './types.js';

const TOOL_CALL_REGEX = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g;

export class HermesParser implements ToolCallParser {
  name = 'hermes';

  canParse(text: string): boolean {
    return text.includes('<tool_call>');
  }

  parse(text: string): ParsedToolCall[] {
    const results: ParsedToolCall[] = [];
    TOOL_CALL_REGEX.lastIndex = 0;

    let match: RegExpExecArray | null;
    while ((match = TOOL_CALL_REGEX.exec(text)) !== null) {
      const inner = match[1].trim();
      try {
        const parsed = JSON.parse(inner);
        if (parsed && typeof parsed.name === 'string') {
          results.push({
            name: parsed.name,
            arguments: parsed.arguments ?? parsed.parameters ?? {},
            id: parsed.id,
          });
        }
      } catch {
        // Malformed JSON inside tool_call tags — skip
      }
    }

    return results;
  }
}
