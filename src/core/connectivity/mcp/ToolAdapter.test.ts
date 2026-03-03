import { describe, it, expect } from 'vitest';
import { adaptMcpTool } from './ToolAdapter.js';
import type { McpToolLike } from './ToolAdapter.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a minimal MCP tool with the given inputSchema overrides.
 */
function makeTool(overrides: Partial<McpToolLike> & Pick<McpToolLike, 'name'>): McpToolLike {
  return {
    description: 'A test tool',
    inputSchema: { type: 'object' },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// adaptMcpTool
// ---------------------------------------------------------------------------

describe('adaptMcpTool', () => {
  // -------------------------------------------------------------------------
  // Basic shape
  // -------------------------------------------------------------------------

  it('preserves name from the MCP tool', () => {
    const adapted = adaptMcpTool(makeTool({ name: 'my_tool' }));
    expect(adapted.name).toBe('my_tool');
  });

  it('preserves description from the MCP tool', () => {
    const adapted = adaptMcpTool(makeTool({ name: 'search', description: 'Search files' }));
    expect(adapted.description).toBe('Search files');
  });

  it('uses empty string when description is undefined', () => {
    const tool: McpToolLike = {
      name: 'no_desc',
      inputSchema: { type: 'object' },
    };
    const adapted = adaptMcpTool(tool);
    expect(adapted.description).toBe('');
  });

  it('returns a parameters object from the AI SDK jsonSchema wrapper', () => {
    const adapted = adaptMcpTool(makeTool({ name: 'tool' }));
    // jsonSchema() returns an object with a jsonSchema property
    expect(adapted.parameters).toBeDefined();
    expect(typeof adapted.parameters).toBe('object');
  });

  // -------------------------------------------------------------------------
  // Simple property schemas
  // -------------------------------------------------------------------------

  it('passes through a simple string property schema', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'search',
        inputSchema: {
          type: 'object',
          properties: { query: { type: 'string', description: 'Search query' } },
          required: ['query'],
        },
      }),
    );

    // The jsonSchema wrapper stores the raw schema in a jsonSchema property
    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    expect((rawSchema['properties'] as Record<string, unknown>)['query']).toMatchObject({
      type: 'string',
      description: 'Search query',
    });
    expect(rawSchema['required']).toEqual(['query']);
  });

  it('passes through multiple properties', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'create_file',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string' },
            content: { type: 'string' },
            overwrite: { type: 'boolean' },
          },
          required: ['path', 'content'],
        },
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    const props = rawSchema['properties'] as Record<string, unknown>;
    expect(props['path']).toMatchObject({ type: 'string' });
    expect(props['content']).toMatchObject({ type: 'string' });
    expect(props['overwrite']).toMatchObject({ type: 'boolean' });
  });

  // -------------------------------------------------------------------------
  // Schema sanitization: $schema keyword is removed
  // -------------------------------------------------------------------------

  it('strips $schema from the inputSchema', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'tool',
        inputSchema: {
          type: 'object',
          $schema: 'http://json-schema.org/draft-07/schema#',
          properties: { x: { type: 'number' } },
        } as McpToolLike['inputSchema'],
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    expect(rawSchema['$schema']).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // Schema sanitization: $defs and definitions are removed
  // -------------------------------------------------------------------------

  it('strips $defs from the inputSchema', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'tool',
        inputSchema: {
          type: 'object',
          $defs: { Foo: { type: 'string' } },
          properties: { x: { $ref: '#/$defs/Foo' } },
        } as McpToolLike['inputSchema'],
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    expect(rawSchema['$defs']).toBeUndefined();
  });

  it('strips definitions from the inputSchema', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'tool',
        inputSchema: {
          type: 'object',
          definitions: { Foo: { type: 'string' } },
        } as McpToolLike['inputSchema'],
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    expect(rawSchema['definitions']).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // Schema sanitization: union type arrays are collapsed
  // -------------------------------------------------------------------------

  it('collapses union type array to first non-null type', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'tool',
        inputSchema: {
          type: 'object',
          properties: {
            value: { type: ['string', 'null'] as unknown as string },
          },
        },
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    const props = rawSchema['properties'] as Record<string, unknown>;
    expect((props['value'] as Record<string, unknown>)['type']).toBe('string');
  });

  it('collapses ["null", "number"] to "number"', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'tool',
        inputSchema: {
          type: 'object',
          properties: {
            count: { type: ['null', 'number'] as unknown as string },
          },
        },
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    const props = rawSchema['properties'] as Record<string, unknown>;
    // "null" is filtered, "number" is kept
    expect((props['count'] as Record<string, unknown>)['type']).toBe('number');
  });

  it('falls back to "string" when type array contains only "null"', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'tool',
        inputSchema: {
          type: 'object',
          properties: {
            data: { type: ['null'] as unknown as string },
          },
        },
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    const props = rawSchema['properties'] as Record<string, unknown>;
    expect((props['data'] as Record<string, unknown>)['type']).toBe('string');
  });

  // -------------------------------------------------------------------------
  // Schema sanitization: nested property schemas are recursively sanitized
  // -------------------------------------------------------------------------

  it('recursively sanitizes nested object properties', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'tool',
        inputSchema: {
          type: 'object',
          properties: {
            nested: {
              type: 'object',
              properties: {
                inner: { type: ['string', 'null'] as unknown as string },
              },
            },
          },
        },
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    const outerProps = rawSchema['properties'] as Record<string, unknown>;
    const nested = outerProps['nested'] as Record<string, unknown>;
    const innerProps = nested['properties'] as Record<string, unknown>;
    expect((innerProps['inner'] as Record<string, unknown>)['type']).toBe('string');
  });

  // -------------------------------------------------------------------------
  // Schema sanitization: array items schemas are recursively sanitized
  // -------------------------------------------------------------------------

  it('recursively sanitizes array items schema', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'tool',
        inputSchema: {
          type: 'object',
          properties: {
            tags: {
              type: 'array',
              items: { type: ['string', 'null'] as unknown as string },
            },
          },
        },
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    const props = rawSchema['properties'] as Record<string, unknown>;
    const tags = props['tags'] as Record<string, unknown>;
    expect((tags['items'] as Record<string, unknown>)['type']).toBe('string');
  });

  // -------------------------------------------------------------------------
  // No-op for schemas that are already clean
  // -------------------------------------------------------------------------

  it('leaves clean schemas unchanged', () => {
    const adapted = adaptMcpTool(
      makeTool({
        name: 'clean_tool',
        inputSchema: {
          type: 'object',
          properties: {
            url: { type: 'string', format: 'uri' },
            count: { type: 'integer', minimum: 1, maximum: 100 },
          },
          required: ['url'],
        },
      }),
    );

    const rawSchema = (adapted.parameters as { jsonSchema: unknown }).jsonSchema as Record<
      string,
      unknown
    >;
    const props = rawSchema['properties'] as Record<string, unknown>;
    expect(props['url']).toMatchObject({ type: 'string', format: 'uri' });
    expect(props['count']).toMatchObject({ type: 'integer', minimum: 1, maximum: 100 });
    expect(rawSchema['required']).toEqual(['url']);
  });
});
