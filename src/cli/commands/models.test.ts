import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseAgentFrontmatter, parseProviderModel, listAgents, type AgentInfo } from './models.js';
import { readFileSync, existsSync, readdirSync } from 'fs';

// ---------------------------------------------------------------------------
// Mock 'fs' module
// ---------------------------------------------------------------------------

vi.mock('fs', () => ({
  readFileSync: vi.fn(),
  existsSync: vi.fn(),
  readdirSync: vi.fn(),
  writeFileSync: vi.fn(),
  appendFileSync: vi.fn(),
}));

const mockReadFileSync = readFileSync as ReturnType<typeof vi.fn>;
const mockExistsSync = existsSync as ReturnType<typeof vi.fn>;
const mockReaddirSync = readdirSync as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  mockExistsSync.mockReturnValue(false);
});

// ---------------------------------------------------------------------------
// parseAgentFrontmatter
// ---------------------------------------------------------------------------

describe('parseAgentFrontmatter', () => {
  it('extracts model_tier and thinking_budget from valid agent file', () => {
    mockReadFileSync.mockReturnValue(`---
name: sn-verifier
version: 2.1.0
description: "Coordinator"
role: COORDINATOR
suitability: BEST_REASONING
runtime: general-purpose
tools:
  - Read
traits: [read-only-audit]
tools_v2:
  allowed: [Read]
  denied: [Write]
runtime:
  model_tier: PREMIUM
  thinking_budget: MAX
iron_laws: []
---

## <role>
  You are the verifier.
</role>
`);

    const result = parseAgentFrontmatter('/fake/sn-verifier.md');
    expect(result).not.toBeNull();
    expect(result!.name).toBe('sn-verifier');
    expect(result!.role).toBe('COORDINATOR');
    expect(result!.suitability).toBe('BEST_REASONING');
    expect(result!.model_tier).toBe('PREMIUM');
    expect(result!.thinking_budget).toBe('MAX');
  });

  it('returns null values for agent with null model_tier', () => {
    mockReadFileSync.mockReturnValue(`---
name: sn-test
role: AUDITOR
suitability: BEST_REASONING
runtime: general-purpose
runtime:
  model_tier: null
  thinking_budget: null
---
`);

    const result = parseAgentFrontmatter('/fake/sn-test.md');
    expect(result).not.toBeNull();
    expect(result!.model_tier).toBe('null');
    expect(result!.thinking_budget).toBe('null');
  });

  it('returns null for file without frontmatter', () => {
    mockReadFileSync.mockReturnValue('# No frontmatter here');
    const result = parseAgentFrontmatter('/fake/bad.md');
    expect(result).toBeNull();
  });

  it('returns null on read error', () => {
    mockReadFileSync.mockImplementation(() => { throw new Error('ENOENT'); });
    const result = parseAgentFrontmatter('/fake/missing.md');
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// parseProviderModel
// ---------------------------------------------------------------------------

describe('parseProviderModel', () => {
  it('parses valid provider:model string', () => {
    const result = parseProviderModel('anthropic:claude-opus-4');
    expect(result).toEqual({ provider: 'anthropic', modelId: 'claude-opus-4' });
  });

  it('handles provider with multiple colons', () => {
    const result = parseProviderModel('openai:gpt-4o:latest');
    expect(result).toEqual({ provider: 'openai', modelId: 'gpt-4o:latest' });
  });

  it('returns null for string without colon', () => {
    expect(parseProviderModel('just-a-model')).toBeNull();
  });

  it('returns null for empty provider', () => {
    expect(parseProviderModel(':model')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// listAgents
// ---------------------------------------------------------------------------

describe('listAgents', () => {
  it('returns empty array when agents directory does not exist', () => {
    mockExistsSync.mockReturnValue(false);
    const agents = listAgents();
    expect(agents).toEqual([]);
  });

  it('lists and sorts agents by tier order', () => {
    // Mock existsSync for development path
    mockExistsSync.mockImplementation((p: string) => {
      const norm = String(p).replace(/\\/g, '/');
      return norm.includes('packages/core/agents');
    });

    mockReaddirSync.mockReturnValue(['sn-mapper-worker.md', 'sn-verifier.md', 'sn-executor.md']);

    mockReadFileSync.mockImplementation((p: string) => {
      const norm = String(p).replace(/\\/g, '/');
      if (norm.includes('sn-verifier')) {
        return `---\nname: sn-verifier\nrole: COORDINATOR\nsuitability: BEST_REASONING\nruntime: general-purpose\nruntime:\n  model_tier: PREMIUM\n  thinking_budget: MAX\n---\n`;
      }
      if (norm.includes('sn-executor')) {
        return `---\nname: sn-executor\nrole: DETERMINISTIC_CODE\nsuitability: BEST_EXECUTION\nruntime: general-purpose\nruntime:\n  model_tier: STRONG\n  thinking_budget: MEDIUM\n---\n`;
      }
      if (norm.includes('sn-mapper-worker')) {
        return `---\nname: sn-mapper-worker\nrole: DEEP_RESEARCHER\nsuitability: BEST_EXECUTION\nruntime: general-purpose\nruntime:\n  model_tier: CHEAPEST\n  thinking_budget: LOW\n---\n`;
      }
      return '';
    });

    const agents = listAgents();
    expect(agents).toHaveLength(3);
    // Should be sorted: PREMIUM first, then STRONG, then CHEAPEST
    expect(agents[0].name).toBe('sn-verifier');
    expect(agents[0].model_tier).toBe('PREMIUM');
    expect(agents[1].name).toBe('sn-executor');
    expect(agents[1].model_tier).toBe('STRONG');
    expect(agents[2].name).toBe('sn-mapper-worker');
    expect(agents[2].model_tier).toBe('CHEAPEST');
  });
});
