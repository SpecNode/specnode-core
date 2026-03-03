/**
 * MCPClientManager — Process-lifetime singleton managing MCP client connections.
 *
 * Responsibilities:
 *  - Connect to configured MCP servers via StdioClientTransport.
 *  - Route server stderr to dedicated log files to prevent console pollution.
 *  - Discover and filter available tools (whitelist / blacklist per server config).
 *  - Route tool calls with per-server or global 30s default timeout.
 *
 * Error handling strategy (per CONTEXT.md):
 *  - Server crash → throw immediately; no auto-restart; caller enters Debugger/HITL.
 *  - Tool call timeout → throw McpError with RequestTimeout code; no retry.
 *  - Empty tool list → throw immediately at connect time (fail-fast misconfiguration).
 *
 * Usage:
 *   const manager = MCPClientManager.getInstance();
 *   await manager.connectAll(config.getMcpServers());
 *   const tools = manager.getAvailableTools();
 *   const result = await manager.callTool('github', 'create_issue', { ... });
 *   await manager.disconnectAll();
 */

import fs from 'node:fs';
import path from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';

import type { MCPServerConfig } from './types.js';
import { adaptMcpTool } from './ToolAdapter.js';
import type { AdaptedTool, McpToolLike } from './ToolAdapter.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Global default timeout for MCP tool calls (ms). */
const DEFAULT_TIMEOUT_MS = 30_000;

/** SpecNode client identity sent during MCP protocol handshake. */
const CLIENT_IDENTITY = { name: 'specnode', version: '1.0.0' };

/** Directory where per-server stderr logs are written. */
const LOG_DIR = '.specnode/logs/mcp';

// ---------------------------------------------------------------------------
// Internal state per connected server
// ---------------------------------------------------------------------------

interface ServerEntry {
  client: Client;
  transport: StdioClientTransport;
  config: MCPServerConfig;
  /** Filtered + adapted tools exposed to the LLM for this server. */
  tools: AdaptedTool[];
}

// ---------------------------------------------------------------------------
// MCPClientManager
// ---------------------------------------------------------------------------

/**
 * Singleton manager for MCP client lifecycle, tool discovery, and routing.
 *
 * Use `MCPClientManager.getInstance()` to access the shared instance.
 */
export class MCPClientManager {
  private static _instance: MCPClientManager | null = null;

  /** Map from server name to its connected client state. */
  private readonly _servers = new Map<string, ServerEntry>();

  private constructor() {}

  /** Return (or create) the process-lifetime singleton. */
  static getInstance(): MCPClientManager {
    if (!MCPClientManager._instance) {
      MCPClientManager._instance = new MCPClientManager();
    }
    return MCPClientManager._instance;
  }

  // -------------------------------------------------------------------------
  // Connection lifecycle
  // -------------------------------------------------------------------------

  /**
   * Connect to all configured MCP servers.
   *
   * For each server:
   *  1. Spawns the process with stderr piped to `.specnode/logs/mcp/<name>.log`.
   *  2. Performs the MCP handshake (connect).
   *  3. Discovers tools via listTools().
   *  4. Applies tool filtering (whitelist takes precedence over blacklist).
   *  5. Throws if no tools remain after filtering (fast-fail on misconfiguration).
   *
   * @param servers - Named server config map from `ConfigManager.getMcpServers()`.
   */
  async connectAll(servers: Record<string, MCPServerConfig>): Promise<void> {
    for (const [name, config] of Object.entries(servers)) {
      await this._connectServer(name, config);
    }
  }

  /**
   * Connect a single named MCP server.
   * Exposed for targeted reconnect scenarios (e.g. during testing).
   */
  async connectServer(name: string, config: MCPServerConfig): Promise<void> {
    await this._connectServer(name, config);
  }

  /** Gracefully disconnect all active MCP clients. */
  async disconnectAll(): Promise<void> {
    for (const [name, entry] of this._servers.entries()) {
      try {
        await entry.client.close();
      } catch {
        // Suppress errors on teardown — server may already be dead
      }
      this._servers.delete(name);
    }
  }

  // -------------------------------------------------------------------------
  // Tool access
  // -------------------------------------------------------------------------

  /**
   * Return all adapted tools across all connected servers.
   *
   * The tool `name` field is preserved verbatim from the MCP server so that
   * `callTool()` can route by exact name match.
   */
  getAvailableTools(): AdaptedTool[] {
    const result: AdaptedTool[] = [];
    for (const entry of this._servers.values()) {
      result.push(...entry.tools);
    }
    return result;
  }

  /**
   * Return the adapted tools for a specific server.
   *
   * @param serverName - The key used in `specnode.config.json` mcp_servers map.
   * @throws Error if the server is not connected.
   */
  getServerTools(serverName: string): AdaptedTool[] {
    const entry = this._getServerEntry(serverName);
    return entry.tools;
  }

  // -------------------------------------------------------------------------
  // Tool invocation
  // -------------------------------------------------------------------------

  /**
   * Invoke a tool on the specified MCP server.
   *
   * Applies timeout from server config, falling back to the 30s global default.
   * Throws on timeout or tool-reported errors (fail-fast, no retry).
   *
   * @param serverName - The server key in mcp_servers config.
   * @param toolName   - Exact tool name as returned by listTools().
   * @param args       - Tool arguments matching the tool's inputSchema.
   * @returns The raw MCP CallToolResult content array.
   * @throws Error on timeout or tool-reported failure.
   * @throws McpError on protocol-level errors.
   */
  async callTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const entry = this._getServerEntry(serverName);
    const timeout = entry.config.timeout ?? DEFAULT_TIMEOUT_MS;

    try {
      const result = await entry.client.callTool(
        { name: toolName, arguments: args },
        undefined,
        { timeout },
      );

      if (result.isError) {
        throw new Error(
          `MCP tool '${toolName}' on server '${serverName}' returned an error: ${JSON.stringify(result.content)}`,
        );
      }

      return result.content;
    } catch (error) {
      if (error instanceof McpError && error.code === ErrorCode.RequestTimeout) {
        throw new Error(
          `MCP tool '${toolName}' on server '${serverName}' timed out after ${timeout}ms`,
        );
      }
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private async _connectServer(name: string, config: MCPServerConfig): Promise<void> {
    // Ensure log directory exists
    fs.mkdirSync(LOG_DIR, { recursive: true });

    const transport = new StdioClientTransport({
      command: config.command,
      args: config.args ?? [],
      env: { ...process.env } as Record<string, string>,
      stderr: 'pipe',
    });

    // Pipe stderr to a dedicated log file (append mode to preserve past logs)
    if (transport.stderr) {
      const logPath = path.join(LOG_DIR, `${name}.log`);
      const logStream = fs.createWriteStream(logPath, { flags: 'a' });
      transport.stderr.pipe(logStream);
    }

    // Register crash handlers — fail fast rather than hanging
    transport.onerror = (error: Error) => {
      this._servers.delete(name);
      // Log to console.error (not stdout) so it doesn't corrupt JSON-RPC
      console.error(`[MCPClientManager] Server '${name}' transport error: ${error.message}`);
    };

    transport.onclose = () => {
      if (this._servers.has(name)) {
        this._servers.delete(name);
        console.error(`[MCPClientManager] Server '${name}' closed unexpectedly`);
      }
    };

    const client = new Client(CLIENT_IDENTITY, { capabilities: {} });
    await client.connect(transport);

    // Discover tools
    const { tools: rawTools } = await client.listTools();

    if (rawTools.length === 0) {
      await client.close();
      throw new Error(
        `MCP server '${name}' returned no tools. Check server configuration.`,
      );
    }

    // Filter tools per config (whitelist takes precedence over blacklist)
    const filteredTools = this._filterTools(rawTools, config);

    if (filteredTools.length === 0) {
      await client.close();
      throw new Error(
        `MCP server '${name}' has no tools after applying filter configuration. ` +
          `Check allowed_tools / disabled_tools settings.`,
      );
    }

    // Adapt filtered tools to AI SDK format
    const adaptedTools = filteredTools.map((t) => adaptMcpTool(t));

    this._servers.set(name, { client, transport, config, tools: adaptedTools });
  }

  /**
   * Filter MCP tools based on server config.
   *
   * - If `allowed_tools` is specified: only tools in the whitelist pass through.
   * - Else if `disabled_tools` is specified: tools in the blacklist are excluded.
   * - Otherwise: all tools pass through.
   *
   * Whitelist takes precedence when both arrays are present.
   */
  private _filterTools(
    tools: McpToolLike[],
    config: MCPServerConfig,
  ): McpToolLike[] {
    if (config.allowed_tools && config.allowed_tools.length > 0) {
      const allowed = new Set(config.allowed_tools);
      return tools.filter((t) => allowed.has(t.name));
    }

    if (config.disabled_tools && config.disabled_tools.length > 0) {
      const disabled = new Set(config.disabled_tools);
      return tools.filter((t) => !disabled.has(t.name));
    }

    return tools;
  }

  private _getServerEntry(serverName: string): ServerEntry {
    const entry = this._servers.get(serverName);
    if (!entry) {
      throw new Error(
        `MCP server '${serverName}' is not connected. ` +
          `Call connectAll() or connectServer() before accessing tools.`,
      );
    }
    return entry;
  }
}
