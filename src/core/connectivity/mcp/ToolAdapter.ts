/**
 * ToolAdapter — Converts MCP tool schemas to Vercel AI SDK-compatible format.
 *
 * MCP tools carry a JSON Schema `inputSchema` describing their parameters.
 * The Vercel AI SDK's `tool()` builder expects a `parameters` field that is
 * either a Zod schema or a value returned from the AI SDK's `jsonSchema()`
 * helper (which wraps a plain JSON Schema object).
 *
 * This adapter bridges the two representations while sanitizing unsupported
 * JSON Schema keywords that OpenAI function calling does not accept (e.g.,
 * union `type` arrays, `$defs`, etc.).
 */

import { jsonSchema } from 'ai';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Minimal representation of an MCP tool as returned by `client.listTools()`.
 * The actual SDK type is more permissive; we only require the fields we use.
 */
export interface McpToolLike {
  name: string;
  description?: string;
  inputSchema: {
    [key: string]: unknown;
    type: 'object';
    properties?: Record<string, object>;
    required?: string[];
  };
}

/**
 * AI SDK-compatible tool descriptor (without the `execute` callback).
 * The caller (MCPClientManager) attaches `execute` before passing to the LLM.
 */
export interface AdaptedTool {
  /** The tool name — preserved verbatim from the MCP tool. */
  name: string;
  /** Human-readable description forwarded to the LLM. */
  description: string;
  /**
   * JSON Schema wrapped via the AI SDK `jsonSchema()` helper.
   * This satisfies `LanguageModelV3`'s tool parameter requirements.
   */
  parameters: ReturnType<typeof jsonSchema>;
}

// ---------------------------------------------------------------------------
// Schema sanitization
// ---------------------------------------------------------------------------

/**
 * Sanitize a raw MCP JSON Schema into an OpenAI-compatible subset.
 *
 * OpenAI function calling only supports a subset of JSON Schema. Known
 * incompatibilities that must be pruned:
 *
 *   - `type` arrays (e.g. `["string", "null"]`) — replace with first scalar type
 *   - `$schema` keyword — not accepted by OpenAI
 *   - `$defs` / `definitions` — not supported inline; pruned to keep things simple
 *
 * The sanitizer is intentionally conservative: unknown keywords are left as-is
 * because OpenAI silently ignores unfamiliar fields, and aggressive pruning
 * risks breaking valid schemas.
 */
function sanitizeSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(schema)) {
    // Drop top-level meta keywords that confuse OpenAI's parser
    if (key === '$schema' || key === '$defs' || key === 'definitions') {
      continue;
    }

    if (key === 'type' && Array.isArray(value)) {
      // Union types (e.g. ["string", "null"]) — keep only the first non-null type
      const nonNull = (value as string[]).filter((t) => t !== 'null');
      result['type'] = nonNull.length > 0 ? nonNull[0] : 'string';
      continue;
    }

    if (key === 'properties' && value !== null && typeof value === 'object') {
      // Recursively sanitize property sub-schemas
      const sanitizedProps: Record<string, unknown> = {};
      for (const [propKey, propValue] of Object.entries(value as Record<string, unknown>)) {
        sanitizedProps[propKey] =
          propValue !== null && typeof propValue === 'object'
            ? sanitizeSchema(propValue as Record<string, unknown>)
            : propValue;
      }
      result['properties'] = sanitizedProps;
      continue;
    }

    if (key === 'items' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
      result['items'] = sanitizeSchema(value as Record<string, unknown>);
      continue;
    }

    result[key] = value;
  }

  return result;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Convert a single MCP tool into an AI SDK-compatible tool descriptor.
 *
 * @param mcpTool - The tool object returned by `client.listTools()`.
 * @returns An `AdaptedTool` ready to be passed (with an `execute` callback)
 *          to the Vercel AI SDK's `tool()` builder or `generateText({ tools })`.
 */
export function adaptMcpTool(mcpTool: McpToolLike): AdaptedTool {
  const sanitized = sanitizeSchema(mcpTool.inputSchema as Record<string, unknown>);

  return {
    name: mcpTool.name,
    description: mcpTool.description ?? '',
    parameters: jsonSchema(sanitized as Parameters<typeof jsonSchema>[0]),
  };
}
