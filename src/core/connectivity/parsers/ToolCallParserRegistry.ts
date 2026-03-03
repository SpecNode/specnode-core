import type { ToolCallParser, ParsedToolCall } from './types.js';
import { HermesParser } from './HermesParser.js';
import { MistralParser } from './MistralParser.js';
import { GenericJsonParser } from './GenericJsonParser.js';

export class ToolCallParserRegistry {
  private readonly parsers: ToolCallParser[];

  constructor(parsers?: ToolCallParser[]) {
    this.parsers = parsers ?? [
      new HermesParser(),
      new MistralParser(),
      new GenericJsonParser(),
    ];
  }

  parse(text: string): ParsedToolCall[] {
    for (const parser of this.parsers) {
      if (parser.canParse(text)) {
        const results = parser.parse(text);
        if (results.length > 0) return results;
      }
    }
    return [];
  }

  addParser(parser: ToolCallParser): void {
    this.parsers.push(parser);
  }

  getParserNames(): string[] {
    return this.parsers.map(p => p.name);
  }
}
