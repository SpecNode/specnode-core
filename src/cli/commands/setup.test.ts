/**
 * Tests for sn setup command.
 *
 * Covers: command registration, profile presets, non-interactive mode,
 * first-run detection, TTY detection, connectivity checks, config writing.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Command } from 'commander';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// Mock CredentialStore
const mockGet = vi.fn().mockReturnValue(null);
const mockSet = vi.fn();
const mockList = vi.fn().mockReturnValue([]);
const mockBackendName = vi.fn().mockReturnValue('file (AES-256-GCM)');
const mockRemove = vi.fn().mockReturnValue(false);

vi.mock('../../core/connectivity/credential/CredentialStore.js', () => ({
  CredentialStore: vi.fn().mockImplementation(() => ({
    get: mockGet,
    set: mockSet,
    list: mockList,
    remove: mockRemove,
    backendName: mockBackendName,
  })),
}));

// Mock resolveModel
vi.mock('../../core/connectivity/providers/index.js', () => ({
  resolveModel: vi.fn().mockReturnValue({}),
}));

// Mock generateText
vi.mock('ai', () => ({
  generateText: vi.fn().mockResolvedValue({ text: 'pong' }),
}));

// Mock enquirer
vi.mock('enquirer', () => ({
  default: {
    prompt: vi.fn().mockResolvedValue({}),
  },
}));

// Mock fs — partial mock to keep other fs functions working
const mockExistsSync = vi.fn().mockReturnValue(false);
const mockWriteFileSync = vi.fn();
const mockReadFileSync = vi.fn().mockReturnValue('{}');
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    existsSync: (...args: Parameters<typeof actual.existsSync>) => mockExistsSync(...args),
    writeFileSync: (...args: Parameters<typeof actual.writeFileSync>) => mockWriteFileSync(...args),
    readFileSync: (...args: Parameters<typeof actual.readFileSync>) => mockReadFileSync(...args),
  };
});

// Mock dotenv/config to prevent side effects
vi.mock('dotenv/config', () => ({}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import setup, {
  PROVIDER_META,
  PROFILE_PRESETS,
  isFirstRun,
  writeConfig,
  quickConnectivityCheck,
} from './setup.js';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('sn setup command', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExistsSync.mockReturnValue(false);
    mockList.mockReturnValue([]);
    mockGet.mockReturnValue(null);
  });

  afterEach(() => {
    process.exitCode = undefined;
  });

  // -----------------------------------------------------------------------
  // Command registration
  // -----------------------------------------------------------------------

  describe('command registration', () => {
    it('exports a default function', () => {
      expect(typeof setup).toBe('function');
    });

    it('registers setup command on program', () => {
      const program = new Command();
      setup(program);
      const cmd = program.commands.find((c) => c.name() === 'setup');
      expect(cmd).toBeDefined();
      expect(cmd!.description()).toContain('setup wizard');
    });

    it('registers expected options', () => {
      const program = new Command();
      setup(program);
      const cmd = program.commands.find((c) => c.name() === 'setup')!;
      const optNames = cmd.options.map((o) => o.long);
      expect(optNames).toContain('--provider');
      expect(optNames).toContain('--key');
      expect(optNames).toContain('--profile');
      expect(optNames).toContain('--budget');
      expect(optNames).toContain('--status');
      expect(optNames).toContain('--non-interactive');
    });
  });

  // -----------------------------------------------------------------------
  // Provider metadata
  // -----------------------------------------------------------------------

  describe('PROVIDER_META', () => {
    it('defines openai with correct envVar', () => {
      expect(PROVIDER_META.openai.envVar).toBe('OPENAI_API_KEY');
      expect(PROVIDER_META.openai.displayName).toBe('OpenAI');
      expect(PROVIDER_META.openai.models.length).toBeGreaterThan(0);
    });

    it('defines anthropic with correct envVar', () => {
      expect(PROVIDER_META.anthropic.envVar).toBe('ANTHROPIC_API_KEY');
    });

    it('defines google with correct envVar', () => {
      expect(PROVIDER_META.google.envVar).toBe('GOOGLE_GENERATIVE_AI_KEY');
    });

    it('defines ollama with empty envVar (local)', () => {
      expect(PROVIDER_META.ollama.envVar).toBe('');
      expect(PROVIDER_META.ollama.displayName).toContain('local');
    });
  });

  // -----------------------------------------------------------------------
  // Profile presets
  // -----------------------------------------------------------------------

  describe('PROFILE_PRESETS', () => {
    it('minimal profile has only ollama and $0 budget', () => {
      const p = PROFILE_PRESETS.minimal;
      expect(p.providers).toEqual(['ollama']);
      expect(p.budget).toBe(0);
      expect(p.tiers['1']).toBeDefined();
      expect(p.tiers['2']).toBeUndefined();
      expect(p.tiers['3']).toBeUndefined();
    });

    it('balanced profile has ollama + openai + anthropic and $10 budget', () => {
      const p = PROFILE_PRESETS.balanced;
      expect(p.providers).toEqual(['ollama', 'openai', 'anthropic']);
      expect(p.budget).toBe(10);
      expect(p.tiers['1']).toBeDefined();
      expect(p.tiers['2']).toBeDefined();
      expect(p.tiers['3']).toBeDefined();
    });

    it('full profile has all 4 providers and $25 budget', () => {
      const p = PROFILE_PRESETS.full;
      expect(p.providers).toEqual(['ollama', 'openai', 'anthropic', 'google']);
      expect(p.budget).toBe(25);
      expect(p.tiers['3']!.length).toBe(2); // anthropic + google
    });

    it('balanced tier 2 uses gpt-4o-mini', () => {
      const tier2 = PROFILE_PRESETS.balanced.tiers['2'];
      expect(tier2![0].modelId).toBe('gpt-4o-mini');
      expect(tier2![0].provider).toBe('openai');
    });

    it('balanced tier 3 uses claude-3-5-sonnet-latest', () => {
      const tier3 = PROFILE_PRESETS.balanced.tiers['3'];
      expect(tier3![0].modelId).toBe('claude-3-5-sonnet-latest');
      expect(tier3![0].provider).toBe('anthropic');
    });
  });

  // -----------------------------------------------------------------------
  // First-run detection
  // -----------------------------------------------------------------------

  describe('isFirstRun', () => {
    it('returns true when no config and no credentials', () => {
      mockExistsSync.mockReturnValue(false);
      mockList.mockReturnValue([]);
      const store = { list: mockList } as any;
      expect(isFirstRun('/fake/root', store)).toBe(true);
    });

    it('returns false when config exists', () => {
      mockExistsSync.mockReturnValue(true);
      mockList.mockReturnValue([]);
      const store = { list: mockList } as any;
      expect(isFirstRun('/fake/root', store)).toBe(false);
    });

    it('returns false when credentials exist', () => {
      mockExistsSync.mockReturnValue(false);
      mockList.mockReturnValue([{ provider: 'openai', accessToken: 'sk-test' }]);
      const store = { list: mockList } as any;
      expect(isFirstRun('/fake/root', store)).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // Config writing
  // -----------------------------------------------------------------------

  describe('writeConfig', () => {
    it('writes specnode.config.json with correct structure', () => {
      writeConfig('/fake/root', PROFILE_PRESETS.balanced.tiers, 10);

      expect(mockWriteFileSync).toHaveBeenCalledOnce();
      const [path, content] = mockWriteFileSync.mock.calls[0];
      expect(path).toContain('specnode.config.json');

      const parsed = JSON.parse(content as string);
      expect(parsed.budget_usd).toBe(10);
      expect(parsed.tiers).toBeDefined();
      expect(parsed.tiers['1']).toBeDefined();
      expect(parsed.tiers['2']).toBeDefined();
      expect(parsed.tiers['3']).toBeDefined();
    });

    it('writes with 2-space indentation', () => {
      writeConfig('/fake/root', PROFILE_PRESETS.minimal.tiers, 0);
      const [, content] = mockWriteFileSync.mock.calls[0];
      expect(content).toContain('  "budget_usd"');
    });
  });

  // -----------------------------------------------------------------------
  // Connectivity check
  // -----------------------------------------------------------------------

  describe('quickConnectivityCheck', () => {
    it('returns true on successful generateText', async () => {
      const { generateText: mockGenerate } = await import('ai');
      (mockGenerate as any).mockResolvedValueOnce({ text: 'pong' });

      const entry = { modelId: 'gpt-4o-mini', provider: 'openai' as const, label: 'test' };
      const result = await quickConnectivityCheck(entry, 'sk-test');
      expect(result).toBe(true);
    });

    it('returns false on generateText failure', async () => {
      const { generateText: mockGenerate } = await import('ai');
      (mockGenerate as any).mockRejectedValueOnce(new Error('network error'));

      const entry = { modelId: 'gpt-4o-mini', provider: 'openai' as const, label: 'test' };
      const result = await quickConnectivityCheck(entry, 'sk-test');
      expect(result).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // Profile completeness
  // -----------------------------------------------------------------------

  describe('profile completeness', () => {
    it('all profiles have valid provider names', () => {
      const validProviders = new Set(Object.keys(PROVIDER_META));
      for (const [name, profile] of Object.entries(PROFILE_PRESETS)) {
        for (const p of profile.providers) {
          expect(validProviders.has(p), `${name} has invalid provider: ${p}`).toBe(true);
        }
      }
    });

    it('all profile tier entries have valid provider references', () => {
      const validProviders = new Set(Object.keys(PROVIDER_META));
      for (const [name, profile] of Object.entries(PROFILE_PRESETS)) {
        for (const entries of Object.values(profile.tiers)) {
          for (const entry of entries) {
            expect(
              validProviders.has(entry.provider),
              `${name} tier entry has invalid provider: ${entry.provider}`,
            ).toBe(true);
          }
        }
      }
    });

    it('budget is non-negative for all profiles', () => {
      for (const profile of Object.values(PROFILE_PRESETS)) {
        expect(profile.budget).toBeGreaterThanOrEqual(0);
      }
    });
  });
});
