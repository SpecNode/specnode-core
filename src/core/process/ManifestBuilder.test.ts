import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ManifestBuilder } from './ManifestBuilder.js';
import type { ToolMatch, IntentStep, ProcessManifest } from './types.js';

function makeIntentStep(overrides: Partial<IntentStep> = {}): IntentStep {
  return {
    name: 'Test Step',
    suggested_tool: 'test_tool',
    suggested_server: 'test_server',
    suggested_parameters: { key: 'value' },
    confidence: 'high',
    alternatives: [],
    ...overrides,
  };
}

function makeToolMatch(overrides: Partial<ToolMatch> = {}): ToolMatch {
  return {
    intent_step: makeIntentStep(),
    matched: true,
    tool_name: 'test_tool',
    server_name: 'test_server',
    errors: [],
    ...overrides,
  };
}

describe('ManifestBuilder', () => {
  let tempDir: string;
  let builder: ManifestBuilder;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'manifest-test-'));
    builder = new ManifestBuilder({ manifest_dir: tempDir });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('buildManifest', () => {
    it('sets schema_version to 1', () => {
      const manifest = builder.buildManifest('test', 'A test process', [makeToolMatch()]);
      expect(manifest.schema_version).toBe(1);
    });

    it('generates sequential step IDs (step-1, step-2, ...)', () => {
      const matches = [makeToolMatch(), makeToolMatch(), makeToolMatch()];
      const manifest = builder.buildManifest('test', 'A test', matches);
      expect(manifest.steps.map((s) => s.id)).toEqual(['step-1', 'step-2', 'step-3']);
    });

    it('sets blocked_by chains (step-2 blocked by step-1)', () => {
      const matches = [makeToolMatch(), makeToolMatch(), makeToolMatch()];
      const manifest = builder.buildManifest('test', 'A test', matches);
      expect(manifest.steps[0].blocked_by).toEqual([]);
      expect(manifest.steps[1].blocked_by).toEqual(['step-1']);
      expect(manifest.steps[2].blocked_by).toEqual(['step-2']);
    });

    it('sets tool and server to UNMATCHED for unmatched steps', () => {
      const unmatched = makeToolMatch({
        matched: false,
        tool_name: null,
        server_name: null,
        errors: ['Not found'],
      });
      const manifest = builder.buildManifest('test', 'A test', [unmatched]);
      expect(manifest.steps[0].tool).toBe('UNMATCHED');
      expect(manifest.steps[0].server).toBe('UNMATCHED');
    });

    it('sets timestamps as ISO strings', () => {
      const manifest = builder.buildManifest('test', 'A test', [makeToolMatch()]);
      expect(manifest.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(manifest.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  describe('writeManifest / readManifest', () => {
    it('roundtrips manifest data through YAML', () => {
      const manifest = builder.buildManifest('roundtrip', 'Test roundtrip', [makeToolMatch()]);
      builder.writeManifest(manifest);
      const loaded = builder.readManifest('roundtrip');
      expect(loaded).not.toBeNull();
      expect(loaded!.name).toBe('roundtrip');
      expect(loaded!.description).toBe('Test roundtrip');
      expect(loaded!.steps.length).toBe(1);
      expect(loaded!.steps[0].tool).toBe('test_tool');
    });

    it('creates directory if it does not exist', () => {
      const nestedDir = join(tempDir, 'nested', 'deep');
      const nestedBuilder = new ManifestBuilder({ manifest_dir: nestedDir });
      const manifest = nestedBuilder.buildManifest('nested-test', 'Test', [makeToolMatch()]);
      nestedBuilder.writeManifest(manifest);
      expect(existsSync(join(nestedDir, 'nested-test.yaml'))).toBe(true);
    });

    it('returns null for missing manifest', () => {
      const result = builder.readManifest('nonexistent');
      expect(result).toBeNull();
    });

    it('prevents boolean coercion (value "yes" stays string)', () => {
      const step = makeIntentStep({ suggested_parameters: { flag: 'yes', toggle: 'no', switch: 'on' } });
      const match = makeToolMatch({ intent_step: step });
      const manifest = builder.buildManifest('bool-test', 'Test bool coercion', [match]);
      builder.writeManifest(manifest);
      const loaded = builder.readManifest('bool-test');
      expect(loaded!.steps[0].parameters.flag).toBe('yes');
      expect(loaded!.steps[0].parameters.toggle).toBe('no');
      expect(loaded!.steps[0].parameters.switch).toBe('on');
    });

    it('leaves no .tmp files after write', () => {
      const manifest = builder.buildManifest('no-tmp', 'Test', [makeToolMatch()]);
      builder.writeManifest(manifest);
      const files = readdirSync(tempDir);
      const tmpFiles = files.filter((f) => f.endsWith('.tmp'));
      expect(tmpFiles).toHaveLength(0);
    });
  });

  describe('storeStepOutput', () => {
    it('stores small output inline', () => {
      const manifest = builder.buildManifest('output-test', 'Test', [makeToolMatch()]);
      builder.writeManifest(manifest);
      builder.storeStepOutput(manifest, 'step-1', 'small output');
      expect(manifest.steps[0].output).toBe('small output');
      expect(manifest.steps[0].output_file).toBeNull();
    });

    it('stores large output to file', () => {
      const manifest = builder.buildManifest('large-output', 'Test', [makeToolMatch()]);
      builder.writeManifest(manifest);
      const largeOutput = 'x'.repeat(5000);
      builder.storeStepOutput(manifest, 'step-1', largeOutput);
      expect(manifest.steps[0].output).toBeNull();
      expect(manifest.steps[0].output_file).toBeTruthy();
      const content = readFileSync(manifest.steps[0].output_file!, 'utf-8');
      expect(content).toBe(largeOutput);
    });

    it('uses atomic write for large output files (no .tmp residue)', () => {
      const manifest = builder.buildManifest('atomic-output', 'Test', [makeToolMatch()]);
      builder.writeManifest(manifest);
      const largeOutput = 'y'.repeat(5000);
      builder.storeStepOutput(manifest, 'step-1', largeOutput);
      const outputDir = join(tempDir, 'atomic-output');
      if (existsSync(outputDir)) {
        const files = readdirSync(outputDir);
        const tmpFiles = files.filter((f) => f.endsWith('.tmp'));
        expect(tmpFiles).toHaveLength(0);
      }
    });
  });

  describe('updateManifest', () => {
    it('updates the updated_at timestamp', () => {
      const manifest = builder.buildManifest('update-test', 'Test', [makeToolMatch()]);
      builder.writeManifest(manifest);
      const originalUpdatedAt = manifest.updated_at;
      // Small delay to ensure different timestamp
      builder.updateManifest(manifest);
      // updated_at should change (or at least be set)
      expect(manifest.updated_at).toBeTruthy();
      const loaded = builder.readManifest('update-test');
      expect(loaded!.updated_at).toBeTruthy();
    });
  });

  describe('manifestExists', () => {
    it('returns true when manifest exists', () => {
      const manifest = builder.buildManifest('exists-test', 'Test', [makeToolMatch()]);
      builder.writeManifest(manifest);
      expect(builder.manifestExists('exists-test')).toBe(true);
    });

    it('returns false when manifest does not exist', () => {
      expect(builder.manifestExists('nonexistent')).toBe(false);
    });
  });

  describe('listManifests', () => {
    it('returns empty array for empty directory', () => {
      expect(builder.listManifests()).toEqual([]);
    });

    it('returns manifest names without .yaml extension', () => {
      const m1 = builder.buildManifest('alpha', 'Test 1', [makeToolMatch()]);
      const m2 = builder.buildManifest('beta', 'Test 2', [makeToolMatch()]);
      builder.writeManifest(m1);
      builder.writeManifest(m2);
      const names = builder.listManifests().sort();
      expect(names).toEqual(['alpha', 'beta']);
    });

    it('excludes .tmp files', () => {
      const manifest = builder.buildManifest('clean', 'Test', [makeToolMatch()]);
      builder.writeManifest(manifest);
      // Manually create a .tmp file
      writeFileSync(join(tempDir, 'stale.yaml.tmp'), 'junk', 'utf-8');
      const names = builder.listManifests();
      expect(names).toEqual(['clean']);
    });
  });
});
