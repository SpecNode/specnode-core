import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { ModuleLoader } from './ModuleLoader.js';
import { ExtensionRegistry } from './ExtensionRegistry.js';
import { ModuleRegistry } from './ModuleRegistry.js';

describe('ModuleLoader', () => {
  let tempDir: string;
  const originalEnv = process.env.SPECNODE_TIER;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'sn-modloader-'));
    ExtensionRegistry.resetInstance();
    ModuleRegistry.resetInstance();
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
    if (originalEnv === undefined) {
      delete process.env.SPECNODE_TIER;
    } else {
      process.env.SPECNODE_TIER = originalEnv;
    }
  });

  it('returns empty array when packages/modules/ does not exist', async () => {
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toEqual([]);
  });

  it('returns empty array when packages/modules/ is empty', async () => {
    mkdirSync(join(tempDir, 'packages', 'modules'), { recursive: true });
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toEqual([]);
  });

  it('skips directories without package.json', async () => {
    const modDir = join(tempDir, 'packages', 'modules', 'empty-mod');
    mkdirSync(modDir, { recursive: true });
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toEqual([]);
  });

  it('skips directories where specnode.module is not true', async () => {
    const modDir = join(tempDir, 'packages', 'modules', 'not-a-module');
    mkdirSync(modDir, { recursive: true });
    writeFileSync(join(modDir, 'package.json'), JSON.stringify({
      name: 'not-a-module',
      version: '1.0.0',
    }));
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toEqual([]);
  });

  it('reports error when module has no entry point', async () => {
    const modDir = join(tempDir, 'packages', 'modules', 'no-entry');
    mkdirSync(modDir, { recursive: true });
    writeFileSync(join(modDir, 'package.json'), JSON.stringify({
      name: '@specnode/no-entry',
      version: '0.1.0',
      specnode: { module: true, tier: 'business', displayName: 'No Entry' },
    }));
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe('error');
    expect(results[0].error).toContain('No entry point found');
  });

  it('records tier_restricted modules without loading them', async () => {
    process.env.SPECNODE_TIER = 'free';
    const modDir = join(tempDir, 'packages', 'modules', 'premium');
    mkdirSync(modDir, { recursive: true });
    writeFileSync(join(modDir, 'package.json'), JSON.stringify({
      name: '@specnode/premium',
      version: '0.1.0',
      specnode: { module: true, tier: 'business', displayName: 'Premium' },
    }));
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe('tier_restricted');
    expect(results[0].name).toBe('premium');
    // Verify it was registered in ModuleRegistry
    expect(ModuleRegistry.getInstance().getModules()).toHaveLength(1);
    expect(ModuleRegistry.getInstance().getModules()[0].status).toBe('tier_restricted');
  });

  it('loads modules with valid entry points', async () => {
    const modDir = join(tempDir, 'packages', 'modules', 'test-mod');
    mkdirSync(modDir, { recursive: true });
    writeFileSync(join(modDir, 'package.json'), JSON.stringify({
      name: '@specnode/test-mod',
      version: '1.0.0',
      specnode: { module: true, tier: 'free', displayName: 'Test Module' },
    }));
    // Create a valid ESM entry point
    writeFileSync(join(modDir, 'index.js'), `
      export async function register(core) {
        core.registerSkills({ skillsDir: '${join(modDir, 'skills').replace(/\\/g, '\\\\')}' });
      }
    `);
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe('loaded');
    expect(results[0].name).toBe('test-mod');
    // Verify skill path was registered
    expect(ExtensionRegistry.getInstance().getSkillPaths()).toHaveLength(1);
  });

  it('isolates failures — one broken module does not affect others', async () => {
    const modulesDir = join(tempDir, 'packages', 'modules');

    // Module A: broken entry point
    const modA = join(modulesDir, 'broken');
    mkdirSync(modA, { recursive: true });
    writeFileSync(join(modA, 'package.json'), JSON.stringify({
      name: '@specnode/broken',
      version: '0.1.0',
      specnode: { module: true, tier: 'free', displayName: 'Broken' },
    }));
    writeFileSync(join(modA, 'index.js'), 'throw new Error("Module A is broken");');

    // Module B: valid entry point
    const modB = join(modulesDir, 'working');
    mkdirSync(modB, { recursive: true });
    writeFileSync(join(modB, 'package.json'), JSON.stringify({
      name: '@specnode/working',
      version: '0.2.0',
      specnode: { module: true, tier: 'free', displayName: 'Working' },
    }));
    writeFileSync(join(modB, 'index.js'), 'export async function register(core) {}');

    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toHaveLength(2);

    const broken = results.find(r => r.name === 'broken');
    const working = results.find(r => r.name === 'working');
    expect(broken?.status).toBe('error');
    expect(working?.status).toBe('loaded');
  });

  it('discovers modules in alphabetical order', async () => {
    const modulesDir = join(tempDir, 'packages', 'modules');
    for (const name of ['zebra', 'alpha', 'middle']) {
      const d = join(modulesDir, name);
      mkdirSync(d, { recursive: true });
      writeFileSync(join(d, 'package.json'), JSON.stringify({
        name: `@specnode/${name}`,
        version: '0.1.0',
        specnode: { module: true, tier: 'free', displayName: name },
      }));
    }
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results.map(r => r.name)).toEqual(['alpha', 'middle', 'zebra']);
  });

  it('defaults tier to enterprise when specnode.tier is missing', async () => {
    const modDir = join(tempDir, 'packages', 'modules', 'no-tier');
    mkdirSync(modDir, { recursive: true });
    writeFileSync(join(modDir, 'package.json'), JSON.stringify({
      name: '@specnode/no-tier',
      version: '0.1.0',
      specnode: { module: true, displayName: 'No Tier' },
    }));
    const loader = new ModuleLoader(tempDir);
    const results = await loader.loadAll();
    expect(results).toHaveLength(1);
    expect(results[0].tier).toBe('enterprise');
  });
});
