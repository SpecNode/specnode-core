import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { StateManager } from '../StateManager.js';
import { ManualGenerator } from './ManualGenerator.js';
import type { MapperEngine } from '../mapper/MapperEngine.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { RepomapEntry, SymbolInfo } from '../mapper/types.js';

function buildMockEntries(tmpDir: string): RepomapEntry[] {
  return [
    {
      path: path.join(tmpDir, 'src/core/Foo.ts'),
      relativePath: 'src/core/Foo.ts',
      hash: 'foohash1',
      tokens: 50,
      symbols: [{ name: 'Foo', kind: 'class' as const }],
      depthLevel: 'symbol' as const,
      imports: [path.join(tmpDir, 'src/core/Bar.ts')],
      connectivityScore: 3,
      updatedAt: Date.now(),
    },
    {
      path: path.join(tmpDir, 'src/core/Bar.ts'),
      relativePath: 'src/core/Bar.ts',
      hash: 'barhash1',
      tokens: 30,
      symbols: [{ name: 'doBar', kind: 'function' as const }],
      depthLevel: 'symbol' as const,
      imports: [],
      connectivityScore: 2,
      updatedAt: Date.now(),
    },
    {
      path: path.join(tmpDir, 'src/cli/Main.ts'),
      relativePath: 'src/cli/Main.ts',
      hash: 'mainhash1',
      tokens: 40,
      symbols: [{ name: 'main', kind: 'const' as const }],
      depthLevel: 'symbol' as const,
      imports: [path.join(tmpDir, 'src/core/Foo.ts')],
      connectivityScore: 1,
      updatedAt: Date.now(),
    },
  ];
}

describe('ManualGenerator', () => {
  let tmpDir: string;
  let stateManager: StateManager;
  let mockEntries: RepomapEntry[];
  let mockMapperEngine: MapperEngine;
  let mockLlmRouter: LLMRouter;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-test-'));
    stateManager = new StateManager(path.join(tmpDir, 'test.db'));
    stateManager.initialize();

    // Create fixture files
    fs.mkdirSync(path.join(tmpDir, 'src/core'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'src/cli'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src/core/Foo.ts'), 'export class Foo { bar() {} }');
    fs.writeFileSync(path.join(tmpDir, 'src/core/Bar.ts'), 'import { Foo } from "./Foo.js";\nexport function doBar(f: Foo) {}');
    fs.writeFileSync(path.join(tmpDir, 'src/cli/Main.ts'), 'import { Foo } from "../core/Foo.js";\nexport const main = () => {}');

    mockEntries = buildMockEntries(tmpDir);

    mockMapperEngine = {
      sync: vi.fn().mockResolvedValue({ scanned: 3, updated: 0, removed: 0 }),
      getEntries: vi.fn().mockReturnValue(mockEntries),
    } as unknown as MapperEngine;

    mockLlmRouter = {
      execute: vi.fn().mockResolvedValue({
        text: '<module path="src/core/Foo.ts">\nManages Foo instances and coordinates bar operations.\n</module>\n<module path="src/core/Bar.ts">\nProvides doBar helper for processing Foo objects.\n</module>\n<module path="src/cli/Main.ts">\nCLI entry point that bootstraps the application.\n</module>',
        model: 'test',
        provider: 'test',
        latencyMs: 100,
      }),
    } as unknown as LLMRouter;
  });

  afterEach(() => {
    stateManager.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('generate produces MANUAL.md with expected structure', async () => {
    const generator = new ManualGenerator(stateManager, mockMapperEngine, null, tmpDir);
    const result = await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
    expect(fs.existsSync(result.outputPath)).toBe(true);
    const content = fs.readFileSync(result.outputPath, 'utf-8');
    expect(content).toContain('# ');
    expect(content).toContain('## Table of Contents');
    expect(content).toContain('## Architecture');
    expect(content).toContain('### Foo');
    expect(content).toContain('### Bar');
    expect(content).toContain('### Main');
    expect(content).toContain('<!-- section:src/core/Foo.ts -->');
    expect(content).toContain('<!-- /section:src/core/Foo.ts -->');
  });

  it('generate with noLlm uses fallback descriptions', async () => {
    const generator = new ManualGenerator(stateManager, mockMapperEngine, mockLlmRouter, tmpDir);
    const result = await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
    const content = fs.readFileSync(result.outputPath, 'utf-8');
    expect(content).toContain('<!-- generated: fallback -->');
    expect((mockLlmRouter.execute as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it('generate with LLM calls LLMRouter and caches descriptions', async () => {
    const generator = new ManualGenerator(stateManager, mockMapperEngine, mockLlmRouter, tmpDir);
    await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md') });
    expect((mockLlmRouter.execute as ReturnType<typeof vi.fn>)).toHaveBeenCalled();
    const cached = stateManager.getModuleDescription('src/core/Foo.ts');
    expect(cached).toBeDefined();
    expect(cached!.description_text).toContain('Foo');
  });

  it('generate with LLM uses cache on second run', async () => {
    const generator = new ManualGenerator(stateManager, mockMapperEngine, mockLlmRouter, tmpDir);
    await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md') });
    const callsBefore = (mockLlmRouter.execute as ReturnType<typeof vi.fn>).mock.calls.length;
    await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md') });
    const callsAfter = (mockLlmRouter.execute as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(callsAfter).toBe(callsBefore); // No new calls
  });

  it('generate with fresh bypasses cache', async () => {
    const generator = new ManualGenerator(stateManager, mockMapperEngine, mockLlmRouter, tmpDir);
    await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md') });
    const callsBefore = (mockLlmRouter.execute as ReturnType<typeof vi.fn>).mock.calls.length;
    await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), fresh: true });
    const callsAfter = (mockLlmRouter.execute as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(callsAfter).toBeGreaterThan(callsBefore);
  });

  it('preview mode returns outline without writing file', async () => {
    const outPath = path.join(tmpDir, 'MANUAL.md');
    const generator = new ManualGenerator(stateManager, mockMapperEngine, null, tmpDir);
    const result = await generator.generate({ preview: true, outputPath: outPath });
    expect(result.preview).toBeDefined();
    expect(result.preview).toContain('Foo');
    expect(fs.existsSync(outPath)).toBe(false);
  });

  it('module sections contain symbol tables', async () => {
    const generator = new ManualGenerator(stateManager, mockMapperEngine, null, tmpDir);
    await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
    const content = fs.readFileSync(path.join(tmpDir, 'MANUAL.md'), 'utf-8');
    expect(content).toContain('| Symbol | Kind |');
    expect(content).toContain('| Foo | class |');
  });

  it('graceful LLM fallback on error', async () => {
    const failingRouter = {
      execute: vi.fn().mockRejectedValue(new Error('LLM unavailable')),
    } as unknown as LLMRouter;
    const generator = new ManualGenerator(stateManager, mockMapperEngine, failingRouter, tmpDir);
    const result = await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md') });
    expect(fs.existsSync(result.outputPath)).toBe(true);
    const content = fs.readFileSync(result.outputPath, 'utf-8');
    expect(content).toContain('<!-- generated: fallback -->');
  });

  describe('incremental regeneration', () => {
    it('incremental updates only changed module sections', async () => {
      const generator = new ManualGenerator(stateManager, mockMapperEngine, null, tmpDir);
      await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });

      // Change one entry's hash
      mockEntries[0] = { ...mockEntries[0], hash: 'foohash2' };
      (mockMapperEngine.getEntries as ReturnType<typeof vi.fn>).mockReturnValue(mockEntries);

      const result = await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
      expect(result.modulesUpdated).toBe(1);
    });

    it('incremental removes sections for deleted modules', async () => {
      const generator = new ManualGenerator(stateManager, mockMapperEngine, null, tmpDir);
      await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });

      // Remove one entry
      const reduced = mockEntries.slice(0, 2);
      (mockMapperEngine.getEntries as ReturnType<typeof vi.fn>).mockReturnValue(reduced);

      await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
      const content = fs.readFileSync(path.join(tmpDir, 'MANUAL.md'), 'utf-8');
      expect(content).not.toContain('<!-- section:src/cli/Main.ts -->');
    });

    it('incremental adds sections for new modules', async () => {
      // Start with 2 entries
      const initial = mockEntries.slice(0, 2);
      (mockMapperEngine.getEntries as ReturnType<typeof vi.fn>).mockReturnValue(initial);
      const generator = new ManualGenerator(stateManager, mockMapperEngine, null, tmpDir);
      await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });

      // Add third entry
      (mockMapperEngine.getEntries as ReturnType<typeof vi.fn>).mockReturnValue(mockEntries);
      await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
      const content = fs.readFileSync(path.join(tmpDir, 'MANUAL.md'), 'utf-8');
      expect(content).toContain('<!-- section:src/cli/Main.ts -->');
    });

    it('fresh flag forces full regeneration', async () => {
      const generator = new ManualGenerator(stateManager, mockMapperEngine, null, tmpDir);
      await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
      const result = await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), fresh: true, noLlm: true });
      expect(result.modulesUpdated).toBe(mockEntries.length);
    });

    it('incremental preserves unchanged sections exactly', async () => {
      const generator = new ManualGenerator(stateManager, mockMapperEngine, null, tmpDir);
      await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
      const firstContent = fs.readFileSync(path.join(tmpDir, 'MANUAL.md'), 'utf-8');
      const barSection1 = firstContent.match(/<!-- section:src\/core\/Bar\.ts -->([\s\S]*?)<!-- \/section:src\/core\/Bar\.ts -->/)?.[0];

      // Change Foo hash only
      mockEntries[0] = { ...mockEntries[0], hash: 'foohash2' };
      (mockMapperEngine.getEntries as ReturnType<typeof vi.fn>).mockReturnValue(mockEntries);

      await generator.generate({ outputPath: path.join(tmpDir, 'MANUAL.md'), noLlm: true });
      const secondContent = fs.readFileSync(path.join(tmpDir, 'MANUAL.md'), 'utf-8');
      const barSection2 = secondContent.match(/<!-- section:src\/core\/Bar\.ts -->([\s\S]*?)<!-- \/section:src\/core\/Bar\.ts -->/)?.[0];

      expect(barSection2).toBe(barSection1);
    });
  });
});
