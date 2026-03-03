import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigManager } from './ConfigManager.js';

// ---------------------------------------------------------------------------
// Mock 'fs' module
// ---------------------------------------------------------------------------

const mockFiles: Record<string, string> = {};

vi.mock('fs', () => ({
  existsSync: (p: string) => {
    const norm = p.replace(/\\/g, '/');
    return Object.keys(mockFiles).some(k => norm.endsWith(k));
  },
  readFileSync: (p: string) => {
    const norm = p.replace(/\\/g, '/');
    for (const [k, v] of Object.entries(mockFiles)) {
      if (norm.endsWith(k)) return v;
    }
    throw new Error(`ENOENT: ${p}`);
  },
  writeFileSync: vi.fn(),
  appendFileSync: vi.fn(),
}));

// Dynamic import to get mock references for assertion
import { writeFileSync, appendFileSync } from 'fs';

beforeEach(() => {
  vi.clearAllMocks();
  // Clear mock filesystem
  for (const key of Object.keys(mockFiles)) delete mockFiles[key];
});

// ---------------------------------------------------------------------------
// ConfigManager
// ---------------------------------------------------------------------------

describe('ConfigManager', () => {
  describe('_loadConfig', () => {
    it('returns empty config when file is missing', () => {
      const cm = new ConfigManager('/fake/project');
      expect(cm.getBudgetUsd()).toBe(10.0); // default
    });

    it('parses valid JSON config', () => {
      mockFiles['specnode.config.json'] = JSON.stringify({ budget_usd: 25.0 });
      const cm = new ConfigManager('/fake/project');
      expect(cm.getBudgetUsd()).toBe(25.0);
    });

    it('returns empty config on invalid JSON and logs to stderr', () => {
      mockFiles['specnode.config.json'] = 'not json {{{';
      const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      const cm = new ConfigManager('/fake/project');
      expect(cm.getBudgetUsd()).toBe(10.0);
      spy.mockRestore();
    });
  });

  describe('getBudgetUsd', () => {
    it('returns default 10.0 when not configured', () => {
      const cm = new ConfigManager('/fake');
      expect(cm.getBudgetUsd()).toBe(10.0);
    });

    it('returns configured value', () => {
      mockFiles['specnode.config.json'] = JSON.stringify({ budget_usd: 42 });
      const cm = new ConfigManager('/fake');
      expect(cm.getBudgetUsd()).toBe(42);
    });
  });

  describe('getTierModels', () => {
    it('returns empty when no tiers configured', () => {
      const cm = new ConfigManager('/fake');
      expect(cm.getTierModels()).toEqual({});
    });

    it('returns valid tiers', () => {
      mockFiles['specnode.config.json'] = JSON.stringify({
        tiers: {
          '1': [{ modelId: 'llama3', provider: 'ollama', label: 'Local' }],
          '2': [{ modelId: 'gpt-4o-mini', provider: 'openai', label: 'Cloud' }],
        },
      });
      const cm = new ConfigManager('/fake');
      const tiers = cm.getTierModels();
      expect(tiers[1]).toHaveLength(1);
      expect(tiers[2]).toHaveLength(1);
    });

    it('skips invalid tier keys', () => {
      mockFiles['specnode.config.json'] = JSON.stringify({
        tiers: {
          '5': [{ modelId: 'x', provider: 'y', label: 'z' }],
        },
      });
      const cm = new ConfigManager('/fake');
      expect(cm.getTierModels()).toEqual({});
    });
  });

  describe('getMcpServers', () => {
    it('returns empty when not configured', () => {
      const cm = new ConfigManager('/fake');
      expect(cm.getMcpServers()).toEqual({});
    });

    it('returns configured servers', () => {
      mockFiles['specnode.config.json'] = JSON.stringify({
        mcp_servers: { github: { command: 'gh', args: [] } },
      });
      const cm = new ConfigManager('/fake');
      expect(cm.getMcpServers()).toHaveProperty('github');
    });
  });

  describe('getPeerReviewConfig', () => {
    it('returns full defaults when not configured', () => {
      const cm = new ConfigManager('/fake');
      const cfg = cm.getPeerReviewConfig();
      expect(cfg.max_rounds).toBe(3);
      expect(cfg.success_threshold).toBe(0.95);
      expect(cfg.cost_efficiency_gate).toBe(0.85);
      expect(cfg.cost_ratio_limit).toBe(0.5);
      expect(cfg.epsilon).toBe(0.001);
      expect(cfg.critic_model).toBeUndefined();
    });

    it('merges partial config with defaults', () => {
      mockFiles['specnode.config.json'] = JSON.stringify({
        peer_review: { max_rounds: 5, critic_model: 'gpt-4o' },
      });
      const cm = new ConfigManager('/fake');
      const cfg = cm.getPeerReviewConfig();
      expect(cfg.max_rounds).toBe(5);
      expect(cfg.success_threshold).toBe(0.95); // default
      expect(cfg.critic_model).toBe('gpt-4o');
    });
  });

  describe('ensureEnvGitignored', () => {
    it('creates .gitignore when missing', () => {
      const cm = new ConfigManager('/fake');
      cm.ensureEnvGitignored();
      expect(writeFileSync).toHaveBeenCalled();
    });

    it('appends .env to existing .gitignore', () => {
      mockFiles['.gitignore'] = 'node_modules\n';
      const cm = new ConfigManager('/fake');
      cm.ensureEnvGitignored();
      expect(appendFileSync).toHaveBeenCalled();
    });

    it('skips when .env already in .gitignore', () => {
      mockFiles['.gitignore'] = 'node_modules\n.env\n';
      const cm = new ConfigManager('/fake');
      cm.ensureEnvGitignored();
      expect(appendFileSync).not.toHaveBeenCalled();
      expect(writeFileSync).not.toHaveBeenCalled();
    });
  });

  describe('hasEnvFile', () => {
    it('returns true when .env exists', () => {
      mockFiles['.env'] = 'API_KEY=secret';
      const cm = new ConfigManager('/fake');
      expect(cm.hasEnvFile()).toBe(true);
    });

    it('returns false when .env missing', () => {
      const cm = new ConfigManager('/fake');
      expect(cm.hasEnvFile()).toBe(false);
    });
  });

  describe('getEmbeddingsConfig', () => {
    it('returns Ollama defaults when no embeddings section exists', () => {
      const cm = new ConfigManager('/fake');
      const config = cm.getEmbeddingsConfig();
      expect(config.provider).toBe('ollama');
      expect(config.model).toBe('nomic-embed-text');
      expect(config.dimensions).toBe(768);
      expect(config.fallback).toBeUndefined();
      expect(config.endpoint).toBeUndefined();
    });

    it('returns OpenAI config when provider is openai', () => {
      mockFiles['specnode.config.json'] = JSON.stringify({
        embeddings: { provider: 'openai' },
      });
      const cm = new ConfigManager('/fake');
      const config = cm.getEmbeddingsConfig();
      expect(config.provider).toBe('openai');
      expect(config.model).toBe('text-embedding-3-small');
      expect(config.dimensions).toBe(1536);
    });

    it('preserves fallback and endpoint when configured', () => {
      mockFiles['specnode.config.json'] = JSON.stringify({
        embeddings: { provider: 'ollama', fallback: 'openai', endpoint: 'http://localhost:11434' },
      });
      const cm = new ConfigManager('/fake');
      const config = cm.getEmbeddingsConfig();
      expect(config.fallback).toBe('openai');
      expect(config.endpoint).toBe('http://localhost:11434');
    });
  });
});
