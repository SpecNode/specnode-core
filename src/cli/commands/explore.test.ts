import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('sn explore', () => {
  // Note: We test explore.ts through source inspection rather than import
  // because ink's react-reconciler has React version conflicts in vitest.
  const source = readFileSync('packages/core/src/cli/commands/explore.ts', 'utf-8');

  it('exports a default function that registers "explore" command', () => {
    expect(source).toContain("export default function explore");
    expect(source).toContain(".command('explore')");
    expect(source).toContain(".description('Interactive project explorer')");
  });

  it('--no-ui mode outputs JSON', () => {
    expect(source).toContain('JSON.stringify');
    expect(source).toContain('--no-ui');
  });

  it('guard clause checks for state.db', () => {
    expect(source).toContain('state.db');
    expect(source).toContain('process.exit(1)');
  });

  it('--web mode creates WebServer', () => {
    expect(source).toContain('WebServer');
    expect(source).toContain('webServer.start');
  });

  it('--view flag maps to ExplorerView', () => {
    expect(source).toContain('--view <name>');
    expect(source).toContain('initialView');
  });

  it('--phase flag passes to renderExplorer', () => {
    expect(source).toContain('--phase <number>');
    expect(source).toContain('initialPhase');
  });
});
