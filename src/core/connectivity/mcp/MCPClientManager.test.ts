import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks — must be declared at top level for vitest hoisting
// ---------------------------------------------------------------------------

// Mock the MCP SDK modules so we never spawn real child processes
vi.mock('@modelcontextprotocol/sdk/client/index.js', () => {
  return {
    Client: vi.fn(),
  };
});

vi.mock('@modelcontextprotocol/sdk/client/stdio.js', () => {
  return {
    StdioClientTransport: vi.fn(),
  };
});

vi.mock('@modelcontextprotocol/sdk/types.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@modelcontextprotocol/sdk/types.js')>();
  return {
    ...actual,
    McpError: class McpError extends Error {
      code: number;
      constructor(code: number, message: string) {
        super(message);
        this.code = code;
        this.name = 'McpError';
      }
    },
    ErrorCode: {
      RequestTimeout: -32001,
    },
  };
});

vi.mock('node:fs', () => ({
  default: {
    mkdirSync: vi.fn(),
    createWriteStream: vi.fn(() => ({
      write: vi.fn(),
      end: vi.fn(),
    })),
  },
}));

// ---------------------------------------------------------------------------
// Imports (after mocks)
// ---------------------------------------------------------------------------

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import { MCPClientManager } from './MCPClientManager.js';
import type { MCPServerConfig } from './types.js';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

const MockClient = vi.mocked(Client);
const MockStdioClientTransport = vi.mocked(StdioClientTransport);

/** Build a mock MCP tool list entry. */
function makeMcpTool(name: string, description = `Tool: ${name}`) {
  return {
    name,
    description,
    inputSchema: {
      type: 'object' as const,
      properties: { input: { type: 'string' } },
      required: ['input'],
    },
  };
}

/** Build a minimal MCPServerConfig. */
function makeConfig(overrides: Partial<MCPServerConfig> = {}): MCPServerConfig {
  return {
    command: 'npx',
    args: ['-y', 'test-mcp-server'],
    ...overrides,
  };
}

/** Create a mock transport instance. */
function makeMockTransport(hasPipeableStderr = false) {
  return {
    stderr: hasPipeableStderr ? { pipe: vi.fn() } : null,
    onerror: undefined as ((e: Error) => void) | undefined,
    onclose: undefined as (() => void) | undefined,
    close: vi.fn().mockResolvedValue(undefined),
  };
}

/** Create a mock Client instance with configurable tool list and callTool behavior. */
function makeMockClient(tools: ReturnType<typeof makeMcpTool>[], callToolResult?: unknown) {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    listTools: vi.fn().mockResolvedValue({ tools }),
    callTool: vi.fn().mockResolvedValue(
      callToolResult ?? { isError: false, content: [{ type: 'text', text: 'ok' }] },
    ),
  };
}

/**
 * Install mock implementations for Client and StdioClientTransport.
 * Must use function() syntax (not arrow functions) for `new` to work.
 */
function setupMocks(
  mockClient: ReturnType<typeof makeMockClient>,
  mockTransport: ReturnType<typeof makeMockTransport>,
) {
  MockClient.mockImplementation(function () {
    return mockClient;
  } as unknown as typeof Client);
  MockStdioClientTransport.mockImplementation(function () {
    return mockTransport;
  } as unknown as typeof StdioClientTransport);
}

/** Set up multiple sequential clients on the same mock transport. */
function setupMultiClientMocks(
  clients: ReturnType<typeof makeMockClient>[],
  mockTransport: ReturnType<typeof makeMockTransport>,
) {
  let callCount = 0;
  MockClient.mockImplementation(function () {
    return clients[callCount++];
  } as unknown as typeof Client);
  MockStdioClientTransport.mockImplementation(function () {
    return mockTransport;
  } as unknown as typeof StdioClientTransport);
}

// ---------------------------------------------------------------------------
// Reset singleton between tests
// ---------------------------------------------------------------------------

function resetSingleton() {
  // Access private static field to reset singleton for test isolation
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (MCPClientManager as any)._instance = null;
}

// ---------------------------------------------------------------------------
// MCPClientManager tests
// ---------------------------------------------------------------------------

describe('MCPClientManager', () => {
  let manager: MCPClientManager;

  beforeEach(() => {
    vi.clearAllMocks();
    resetSingleton();
    manager = MCPClientManager.getInstance();
  });

  afterEach(async () => {
    // Clean up any connected servers
    await manager.disconnectAll();
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // Singleton
  // -------------------------------------------------------------------------

  it('returns the same instance on repeated getInstance() calls', () => {
    const a = MCPClientManager.getInstance();
    const b = MCPClientManager.getInstance();
    expect(a).toBe(b);
  });

  // -------------------------------------------------------------------------
  // connectAll: happy path
  // -------------------------------------------------------------------------

  it('connects to a server and discovers its tools', async () => {
    const tools = [makeMcpTool('search'), makeMcpTool('create_issue')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport(true);
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({ github: makeConfig() });

    expect(mockClient.connect).toHaveBeenCalledOnce();
    expect(mockClient.listTools).toHaveBeenCalledOnce();

    const available = manager.getAvailableTools();
    expect(available).toHaveLength(2);
    expect(available.map((t) => t.name)).toEqual(['search', 'create_issue']);
  });

  it('passes command and args from config to StdioClientTransport', async () => {
    const mockClient = makeMockClient([makeMcpTool('tool')]);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({
      myserver: makeConfig({ command: 'node', args: ['server.js', '--port', '3001'] }),
    });

    expect(MockStdioClientTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'node',
        args: ['server.js', '--port', '3001'],
        stderr: 'pipe',
      }),
    );
  });

  it('connects to multiple servers in sequence', async () => {
    const mockClientA = makeMockClient([makeMcpTool('tool_a')]);
    const mockClientB = makeMockClient([makeMcpTool('tool_b')]);
    const mockTransport = makeMockTransport();
    setupMultiClientMocks([mockClientA, mockClientB], mockTransport);

    await manager.connectAll({
      serverA: makeConfig(),
      serverB: makeConfig({ command: 'python', args: ['server.py'] }),
    });

    const tools = manager.getAvailableTools();
    expect(tools).toHaveLength(2);
    expect(tools.map((t) => t.name)).toEqual(['tool_a', 'tool_b']);
  });

  // -------------------------------------------------------------------------
  // Tool filtering: whitelist (allowed_tools)
  // -------------------------------------------------------------------------

  it('filters tools using allowed_tools whitelist', async () => {
    const tools = [
      makeMcpTool('search'),
      makeMcpTool('create_issue'),
      makeMcpTool('delete_repo'),
      makeMcpTool('list_repos'),
    ];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({
      github: makeConfig({ allowed_tools: ['search', 'create_issue'] }),
    });

    const available = manager.getAvailableTools();
    expect(available).toHaveLength(2);
    expect(available.map((t) => t.name)).toEqual(['search', 'create_issue']);
  });

  it('whitelist excludes tools not in allowed_tools', async () => {
    const tools = [makeMcpTool('allowed_tool'), makeMcpTool('excluded_tool')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({
      server: makeConfig({ allowed_tools: ['allowed_tool'] }),
    });

    const available = manager.getAvailableTools();
    expect(available.map((t) => t.name)).toEqual(['allowed_tool']);
    expect(available.find((t) => t.name === 'excluded_tool')).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // Tool filtering: blacklist (disabled_tools)
  // -------------------------------------------------------------------------

  it('filters tools using disabled_tools blacklist', async () => {
    const tools = [
      makeMcpTool('search'),
      makeMcpTool('create_issue'),
      makeMcpTool('delete_repo'),
    ];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({
      github: makeConfig({ disabled_tools: ['delete_repo'] }),
    });

    const available = manager.getAvailableTools();
    expect(available).toHaveLength(2);
    expect(available.map((t) => t.name)).toEqual(['search', 'create_issue']);
    expect(available.find((t) => t.name === 'delete_repo')).toBeUndefined();
  });

  it('applies disabled_tools to remove multiple tools', async () => {
    const tools = [makeMcpTool('a'), makeMcpTool('b'), makeMcpTool('c'), makeMcpTool('d')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({
      server: makeConfig({ disabled_tools: ['b', 'd'] }),
    });

    const available = manager.getAvailableTools();
    expect(available.map((t) => t.name)).toEqual(['a', 'c']);
  });

  // -------------------------------------------------------------------------
  // Tool filtering: whitelist takes precedence over blacklist
  // -------------------------------------------------------------------------

  it('whitelist takes precedence when both allowed_tools and disabled_tools are set', async () => {
    const tools = [makeMcpTool('a'), makeMcpTool('b'), makeMcpTool('c')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({
      server: makeConfig({
        allowed_tools: ['a'],   // whitelist: only 'a'
        disabled_tools: ['c'],  // blacklist: would remove 'c', but is ignored
      }),
    });

    // Only 'a' should be present — whitelist takes precedence
    const available = manager.getAvailableTools();
    expect(available.map((t) => t.name)).toEqual(['a']);
  });

  // -------------------------------------------------------------------------
  // Tool filtering: no filter = all tools
  // -------------------------------------------------------------------------

  it('returns all tools when no filter is configured', async () => {
    const tools = [makeMcpTool('a'), makeMcpTool('b'), makeMcpTool('c')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({ server: makeConfig() });

    const available = manager.getAvailableTools();
    expect(available).toHaveLength(3);
  });

  // -------------------------------------------------------------------------
  // Error: empty tool list throws
  // -------------------------------------------------------------------------

  it('throws if server returns no tools', async () => {
    const mockClient = makeMockClient([]);  // empty tools
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await expect(manager.connectAll({ server: makeConfig() })).rejects.toThrow(
      "MCP server 'server' returned no tools",
    );
  });

  it('throws if all tools are filtered out by whitelist', async () => {
    const tools = [makeMcpTool('search'), makeMcpTool('delete')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await expect(
      manager.connectAll({
        server: makeConfig({ allowed_tools: ['nonexistent_tool'] }),
      }),
    ).rejects.toThrow("has no tools after applying filter configuration");
  });

  it('throws if all tools are filtered out by blacklist', async () => {
    const tools = [makeMcpTool('only_tool')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await expect(
      manager.connectAll({
        server: makeConfig({ disabled_tools: ['only_tool'] }),
      }),
    ).rejects.toThrow("has no tools after applying filter configuration");
  });

  // -------------------------------------------------------------------------
  // callTool: default 30s timeout
  // -------------------------------------------------------------------------

  it('uses 30s default timeout when server config has no timeout', async () => {
    const tools = [makeMcpTool('search')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    // Config has no timeout property
    await manager.connectAll({ github: makeConfig() });

    await manager.callTool('github', 'search', { input: 'hello' });

    expect(mockClient.callTool).toHaveBeenCalledWith(
      { name: 'search', arguments: { input: 'hello' } },
      undefined,
      { timeout: 30_000 },
    );
  });

  it('uses per-server timeout when configured', async () => {
    const tools = [makeMcpTool('search')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    // Config explicitly sets 10s timeout
    await manager.connectAll({ github: makeConfig({ timeout: 10_000 }) });

    await manager.callTool('github', 'search', { input: 'hello' });

    expect(mockClient.callTool).toHaveBeenCalledWith(
      { name: 'search', arguments: { input: 'hello' } },
      undefined,
      { timeout: 10_000 },
    );
  });

  // -------------------------------------------------------------------------
  // callTool: error handling
  // -------------------------------------------------------------------------

  it('throws a descriptive error when tool returns isError=true', async () => {
    const tools = [makeMcpTool('search')];
    const errorResult = {
      isError: true,
      content: [{ type: 'text', text: 'Tool execution failed: not found' }],
    };
    const mockClient = makeMockClient(tools, errorResult);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({ github: makeConfig() });

    await expect(manager.callTool('github', 'search', { input: 'q' })).rejects.toThrow(
      "MCP tool 'search' on server 'github' returned an error",
    );
  });

  it('throws a timeout error when McpError with RequestTimeout code is thrown', async () => {
    const tools = [makeMcpTool('slow_tool')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    // Make callTool throw a McpError with RequestTimeout code
    mockClient.callTool.mockRejectedValueOnce(
      new (McpError as unknown as new (code: number, msg: string) => Error)(
        ErrorCode.RequestTimeout,
        'Request timed out',
      ),
    );

    await manager.connectAll({ server: makeConfig() });

    await expect(manager.callTool('server', 'slow_tool', {})).rejects.toThrow(
      "timed out after 30000ms",
    );
  });

  it('throws if callTool is called for an unconnected server', async () => {
    await expect(manager.callTool('nonexistent', 'tool', {})).rejects.toThrow(
      "MCP server 'nonexistent' is not connected",
    );
  });

  // -------------------------------------------------------------------------
  // getServerTools
  // -------------------------------------------------------------------------

  it('getServerTools returns only tools for the specified server', async () => {
    const toolsA = [makeMcpTool('tool_a1'), makeMcpTool('tool_a2')];
    const toolsB = [makeMcpTool('tool_b1')];
    const mockClientA = makeMockClient(toolsA);
    const mockClientB = makeMockClient(toolsB);
    const mockTransport = makeMockTransport();
    setupMultiClientMocks([mockClientA, mockClientB], mockTransport);

    await manager.connectAll({
      serverA: makeConfig(),
      serverB: makeConfig({ command: 'python', args: [] }),
    });

    expect(manager.getServerTools('serverA').map((t) => t.name)).toEqual(['tool_a1', 'tool_a2']);
    expect(manager.getServerTools('serverB').map((t) => t.name)).toEqual(['tool_b1']);
  });

  it('getServerTools throws for unconnected server', () => {
    expect(() => manager.getServerTools('missing')).toThrow(
      "MCP server 'missing' is not connected",
    );
  });

  // -------------------------------------------------------------------------
  // disconnectAll
  // -------------------------------------------------------------------------

  it('disconnectAll closes all clients and clears state', async () => {
    const tools = [makeMcpTool('tool')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({ server: makeConfig() });
    expect(manager.getAvailableTools()).toHaveLength(1);

    await manager.disconnectAll();

    expect(mockClient.close).toHaveBeenCalledOnce();
    expect(manager.getAvailableTools()).toHaveLength(0);
  });

  it('disconnectAll is idempotent — safe to call when no servers connected', async () => {
    await expect(manager.disconnectAll()).resolves.not.toThrow();
  });

  it('disconnectAll continues even if a client.close() throws', async () => {
    const toolsA = [makeMcpTool('a')];
    const toolsB = [makeMcpTool('b')];
    const mockClientA = makeMockClient(toolsA);
    const mockClientB = makeMockClient(toolsB);
    const mockTransport = makeMockTransport();

    // First client's close() throws
    mockClientA.close.mockRejectedValueOnce(new Error('close failed'));
    setupMultiClientMocks([mockClientA, mockClientB], mockTransport);

    await manager.connectAll({
      serverA: makeConfig(),
      serverB: makeConfig({ command: 'python', args: [] }),
    });

    // Should not throw even when close() fails
    await expect(manager.disconnectAll()).resolves.not.toThrow();
    expect(manager.getAvailableTools()).toHaveLength(0);
  });

  // -------------------------------------------------------------------------
  // Adapted tool shape
  // -------------------------------------------------------------------------

  it('adapted tools have name, description, and parameters fields', async () => {
    const tools = [makeMcpTool('my_tool', 'Does something useful')];
    const mockClient = makeMockClient(tools);
    const mockTransport = makeMockTransport();
    setupMocks(mockClient, mockTransport);

    await manager.connectAll({ server: makeConfig() });

    const [adapted] = manager.getAvailableTools();
    expect(adapted.name).toBe('my_tool');
    expect(adapted.description).toBe('Does something useful');
    expect(adapted.parameters).toBeDefined();
    expect(typeof adapted.parameters).toBe('object');
  });
});
