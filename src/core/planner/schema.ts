/**
 * PlanEngine Output Schema — PLAN-04
 *
 * Defines the strict structure that the LLM must produce when generating
 * a DAG plan. PlanNodeSchema is used throughout the planning subsystem
 * (PlanEngine, ADREngine, ConstraintChecker).
 */

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

export interface PlanNodeSchema {
  /** Unique node identifier, e.g. "node-01". */
  id: string;
  /** Human-readable title for this node. */
  title: string;
  /** Description of what this node does (for ADR/constraint matching). */
  description?: string;
  /** Human-readable intent summary for the node (e.g. "why" this node exists). */
  abstract?: string;
  /** Execution category — affects Nyquist Rule enforcement. */
  node_type: 'test' | 'implementation' | 'manual_confirmation' | 'mcp_tool';
  /**
   * CLI command that validates this node's work.
   * Required for 'test' and 'implementation' node types.
   */
  command: string;
  /** Optional pattern to match against command output. */
  expected_output?: string;
  /** IDs of nodes that must complete before this one. */
  depends_on: string[];
}

// ---------------------------------------------------------------------------
// JSON Schema constant for LLM prompt injection
// ---------------------------------------------------------------------------

export const PLAN_NODE_JSON_SCHEMA = `
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "array",
  "description": "Ordered list of DAG plan nodes.",
  "items": {
    "type": "object",
    "required": ["id", "title", "node_type", "command", "depends_on", "abstract"],
    "properties": {
      "id": {
        "type": "string",
        "description": "Unique node ID, e.g. node-01"
      },
      "title": {
        "type": "string",
        "description": "Human-readable node title"
      },
      "description": {
        "type": "string",
        "description": "What this node implements or validates"
      },
      "abstract": {
        "type": "string",
        "description": "Technical rationale in format: [Current Problem/State] -> [Specific Resolution Strategy]. 60-300 chars. Must not repeat the title."
      },
      "node_type": {
        "type": "string",
        "enum": ["test", "implementation", "manual_confirmation", "mcp_tool"],
        "description": "Node category — test nodes must precede their implementation nodes; mcp_tool nodes invoke external MCP tools"
      },
      "command": {
        "type": "string",
        "description": "CLI command that validates this node"
      },
      "expected_output": {
        "type": "string",
        "description": "Optional expected output pattern for validation"
      },
      "depends_on": {
        "type": "array",
        "items": { "type": "string" },
        "description": "List of node IDs this node depends on"
      }
    }
  }
}
`.trim();

// ---------------------------------------------------------------------------
// Parser — extracts PlanNodeSchema[] from raw LLM output
// ---------------------------------------------------------------------------

/**
 * Extracts and parses a JSON array of PlanNodeSchema from the LLM's raw
 * text response. Handles markdown code fences and trailing/leading noise.
 *
 * @throws ParseError if no valid JSON array is found.
 */
export function parsePlanOutput(raw: string): PlanNodeSchema[] {
  // 1. Strip markdown code fences (```json ... ``` or ``` ... ```)
  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenceMatch ? fenceMatch[1].trim() : raw.trim();

  // 2. Try direct parse
  try {
    const parsed = JSON.parse(candidate);
    if (Array.isArray(parsed)) {
      return validateNodes(parsed);
    }
    // Some LLMs wrap in { "nodes": [...] }
    if (parsed && Array.isArray(parsed.nodes)) {
      return validateNodes(parsed.nodes);
    }
  } catch {
    // Fall through to extraction
  }

  // 3. Extract the first JSON array from the text
  const arrayMatch = candidate.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try {
      const parsed = JSON.parse(arrayMatch[0]);
      if (Array.isArray(parsed)) {
        return validateNodes(parsed);
      }
    } catch {
      // Fall through
    }
  }

  throw new Error(
    `parsePlanOutput: could not extract a valid PlanNodeSchema[] from LLM output.\n` +
      `First 200 chars: ${raw.slice(0, 200)}`
  );
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function validateNodes(nodes: unknown[]): PlanNodeSchema[] {
  return nodes.map((node, idx) => {
    if (typeof node !== 'object' || node === null) {
      throw new Error(`Node at index ${idx} is not an object.`);
    }
    const n = node as Record<string, unknown>;

    if (typeof n.id !== 'string' || !n.id) {
      throw new Error(`Node at index ${idx} missing required 'id'.`);
    }
    if (typeof n.title !== 'string' || !n.title) {
      throw new Error(`Node at index ${idx} missing required 'title'.`);
    }
    const validTypes = ['test', 'implementation', 'manual_confirmation', 'mcp_tool'];
    if (!validTypes.includes(n.node_type as string)) {
      throw new Error(
        `Node '${n.id}' has invalid node_type '${n.node_type}'. Must be one of: ${validTypes.join(', ')}.`
      );
    }
    if (typeof n.command !== 'string') {
      throw new Error(`Node '${n.id}' missing required 'command'.`);
    }
    if (!Array.isArray(n.depends_on)) {
      throw new Error(`Node '${n.id}' missing required 'depends_on' array.`);
    }

    return {
      id: n.id as string,
      title: n.title as string,
      description: typeof n.description === 'string' ? n.description : undefined,
      abstract: typeof n.abstract === 'string' ? n.abstract : undefined,
      node_type: n.node_type as PlanNodeSchema['node_type'],
      command: n.command as string,
      expected_output: typeof n.expected_output === 'string' ? n.expected_output : undefined,
      depends_on: (n.depends_on as unknown[]).map(String),
    };
  });
}
