import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { HookScanner } from './HookScanner.js';
import { HookRegistry } from './HookRegistry.js';

describe('HookScanner', () => {
  let hookDir: string;

  beforeEach(() => {
    hookDir = join(tmpdir(), `specnode-hooks-${randomUUID()}`);
    mkdirSync(hookDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(hookDir, { recursive: true, force: true });
  });

  it('returns empty array for missing directory', async () => {
    const scanner = new HookScanner({ directory: join(hookDir, 'nonexistent') });
    const files = await scanner.scan();
    expect(files).toHaveLength(0);
  });

  it('scans .hook.js files', async () => {
    writeFileSync(join(hookDir, 'wave.hook.js'), `
      module.exports = {
        hooks: [
          { event: 'wave:start', name: 'wave-log', handler: () => {} }
        ]
      };
    `);

    const scanner = new HookScanner({ directory: hookDir });
    const files = await scanner.scan();
    expect(files).toHaveLength(1);
    expect(files[0].hooks).toHaveLength(1);
    expect(files[0].hooks[0].event).toBe('wave:start');
  });

  it('ignores non-hook files', async () => {
    writeFileSync(join(hookDir, 'utils.js'), 'module.exports = {};');
    writeFileSync(join(hookDir, 'README.md'), '# Hooks');

    const scanner = new HookScanner({ directory: hookDir });
    const files = await scanner.scan();
    expect(files).toHaveLength(0);
  });

  it('handles files that fail to import', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    writeFileSync(join(hookDir, 'broken.hook.js'), 'throw new Error("syntax");');

    const scanner = new HookScanner({ directory: hookDir });
    const files = await scanner.scan();
    expect(files).toHaveLength(0);
    stderr.mockRestore();
  });

  it('scanAndRegister loads hooks into registry', async () => {
    writeFileSync(join(hookDir, 'test.hook.js'), `
      module.exports = {
        hooks: [
          { event: 'test:a', name: 'hook-a', handler: () => {} },
          { event: 'test:b', name: 'hook-b', handler: () => {} }
        ]
      };
    `);

    const scanner = new HookScanner({ directory: hookDir });
    const registry = new HookRegistry();
    const count = await scanner.scanAndRegister(registry);

    expect(count).toBe(2);
    expect(registry.size).toBe(2);
  });

  it('getDirectory returns configured path', () => {
    const scanner = new HookScanner({ directory: '/some/path' });
    expect(scanner.getDirectory()).toBe('/some/path');
  });
});
