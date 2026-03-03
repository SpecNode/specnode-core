import { describe, it, expect } from 'vitest';
import { HermesParser } from './HermesParser.js';
import { MistralParser } from './MistralParser.js';
import { GenericJsonParser } from './GenericJsonParser.js';
import { ToolCallParserRegistry } from './ToolCallParserRegistry.js';

describe('HermesParser', () => {
  const parser = new HermesParser();

  it('detects Hermes tool_call tags', () => {
    expect(parser.canParse('Some text <tool_call> json </tool_call>')).toBe(true);
    expect(parser.canParse('No tool calls here')).toBe(false);
  });

  it('parses single tool call', () => {
    const text = `Here is the result:
<tool_call>
{"name": "search", "arguments": {"query": "weather"}}
</tool_call>`;
    const results = parser.parse(text);
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('search');
    expect(results[0].arguments).toEqual({ query: 'weather' });
  });

  it('parses multiple tool calls', () => {
    const text = `<tool_call>
{"name": "search", "arguments": {"q": "a"}}
</tool_call>
Some text between
<tool_call>
{"name": "calculate", "arguments": {"expr": "2+2"}}
</tool_call>`;
    const results = parser.parse(text);
    expect(results).toHaveLength(2);
    expect(results[0].name).toBe('search');
    expect(results[1].name).toBe('calculate');
  });

  it('handles parameters alias for arguments', () => {
    const text = `<tool_call>{"name": "test", "parameters": {"x": 1}}</tool_call>`;
    const results = parser.parse(text);
    expect(results[0].arguments).toEqual({ x: 1 });
  });

  it('skips malformed JSON', () => {
    const text = `<tool_call>not json at all</tool_call>`;
    expect(parser.parse(text)).toHaveLength(0);
  });
});

describe('MistralParser', () => {
  const parser = new MistralParser();

  it('detects Mistral marker', () => {
    expect(parser.canParse('[TOOL_CALLS] [...]')).toBe(true);
    expect(parser.canParse('Normal text')).toBe(false);
  });

  it('parses array format', () => {
    const text = `[TOOL_CALLS] [{"name": "get_weather", "arguments": {"city": "NYC"}}]`;
    const results = parser.parse(text);
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('get_weather');
    expect(results[0].arguments).toEqual({ city: 'NYC' });
  });

  it('parses multiple calls in array', () => {
    const text = `[TOOL_CALLS] [
      {"name": "search", "arguments": {"q": "a"}},
      {"name": "fetch", "arguments": {"url": "http://example.com"}}
    ]`;
    const results = parser.parse(text);
    expect(results).toHaveLength(2);
  });

  it('falls back to line-by-line parsing', () => {
    const text = `[TOOL_CALLS]
{"name": "tool1", "arguments": {"x": 1}}
{"name": "tool2", "arguments": {"y": 2}}`;
    const results = parser.parse(text);
    expect(results).toHaveLength(2);
  });
});

describe('GenericJsonParser', () => {
  const parser = new GenericJsonParser();

  it('detects JSON code blocks with tool indicators', () => {
    expect(parser.canParse('```json\n{"name": "test"}\n```')).toBe(true);
    expect(parser.canParse('No code blocks')).toBe(false);
  });

  it('parses direct tool call in code block', () => {
    const text = '```json\n{"name": "search", "arguments": {"q": "test"}}\n```';
    const results = parser.parse(text);
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('search');
  });

  it('parses OpenAI-style function format', () => {
    const text = '```json\n{"function": {"name": "calc", "arguments": "{\\"x\\": 1}"}, "id": "call_1"}\n```';
    const results = parser.parse(text);
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('calc');
    expect(results[0].id).toBe('call_1');
  });

  it('parses tool_calls wrapper', () => {
    const text = '```json\n{"tool_calls": [{"name": "a", "arguments": {}}, {"name": "b", "arguments": {}}]}\n```';
    const results = parser.parse(text);
    expect(results).toHaveLength(2);
  });

  it('parses array of tool calls', () => {
    const text = '```\n[{"name": "x", "arguments": {"v": 1}}]\n```';
    const results = parser.parse(text);
    expect(results).toHaveLength(1);
  });

  it('skips non-tool JSON', () => {
    const text = '```json\n{"status": "ok", "data": [1,2,3]}\n```';
    const results = parser.parse(text);
    expect(results).toHaveLength(0);
  });
});

describe('ToolCallParserRegistry', () => {
  const registry = new ToolCallParserRegistry();

  it('auto-detects Hermes format', () => {
    const text = `<tool_call>{"name": "test", "arguments": {}}</tool_call>`;
    const results = registry.parse(text);
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('test');
  });

  it('auto-detects Mistral format', () => {
    const text = `[TOOL_CALLS] [{"name": "test", "arguments": {}}]`;
    const results = registry.parse(text);
    expect(results).toHaveLength(1);
  });

  it('auto-detects generic JSON format', () => {
    const text = '```json\n{"name": "test", "arguments": {"k": "v"}}\n```';
    const results = registry.parse(text);
    expect(results).toHaveLength(1);
  });

  it('returns empty array for unparseable text', () => {
    expect(registry.parse('Just a normal response with no tool calls.')).toHaveLength(0);
  });

  it('lists parser names', () => {
    expect(registry.getParserNames()).toEqual(['hermes', 'mistral', 'generic-json']);
  });

  it('supports custom parsers', () => {
    const custom = new ToolCallParserRegistry();
    custom.addParser({
      name: 'custom',
      canParse: (t) => t.includes('CUSTOM:'),
      parse: (t) => [{ name: t.split('CUSTOM:')[1].trim(), arguments: {} }],
    });
    const results = custom.parse('CUSTOM: my_tool');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('my_tool');
  });
});
