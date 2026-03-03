/**
 * MCP (Model Context Protocol) type definitions.
 *
 * Defines configuration interfaces for MCP servers in specnode.config.json,
 * including tool filtering to prevent token budget exhaustion from large
 * servers with many tools (e.g., GitHub).
 */

/**
 * Configuration for a single MCP server entry in specnode.config.json.
 *
 * Example:
 * {
 *   "mcp_servers": {
 *     "github": {
 *       "command": "npx",
 *       "args": ["-y", "@modelcontextprotocol/server-github"],
 *       "env": { "GITHUB_TOKEN": "${GITHUB_TOKEN}" },
 *       "timeout": 30000,
 *       "allowed_tools": ["create_issue", "search_repositories"]
 *     }
 *   }
 * }
 */
export interface MCPServerConfig {
  /** The executable to run (e.g., "npx", "node", "/path/to/server"). */
  command: string;

  /** Arguments passed to the command (e.g., ["-y", "@modelcontextprotocol/server-github"]). */
  args: string[];

  /**
   * Environment variables to pass to the server process.
   * Inherits from host environment by default; use this to override specific vars.
   * Do NOT commit secrets here — reference env vars from .env instead.
   */
  env?: Record<string, string>;

  /**
   * Per-server request timeout in milliseconds.
   * Defaults to 30000ms (30s) if not specified.
   */
  timeout?: number;

  /**
   * Whitelist: only these tools will be exposed to the LLM.
   * If specified, disabled_tools is ignored.
   * Useful for large MCP servers to avoid token budget exhaustion.
   */
  allowed_tools?: string[];

  /**
   * Blacklist: these tools will be excluded from the LLM's tool list.
   * Only applied when allowed_tools is not specified.
   */
  disabled_tools?: string[];
}
