export interface ParsedToolCall {
  name: string;
  arguments: Record<string, unknown>;
  id?: string;
}

export interface ToolCallParser {
  name: string;
  canParse(text: string): boolean;
  parse(text: string): ParsedToolCall[];
}
