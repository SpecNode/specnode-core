import { describe, it, expect } from 'vitest';
import { Command } from 'commander';
import { registerManual } from './manual.js';

describe('registerManual', () => {
  it('registers manual parent command', () => {
    const utilCmd = new Command();
    registerManual(utilCmd);
    const names = utilCmd.commands.map(c => c.name());
    expect(names).toContain('manual');
  });

  it('manual command has generate subcommand', () => {
    const utilCmd = new Command();
    registerManual(utilCmd);
    const manual = utilCmd.commands.find(c => c.name() === 'manual')!;
    const subNames = manual.commands.map(c => c.name());
    expect(subNames).toContain('generate');
  });

  it('manual command has check subcommand', () => {
    const utilCmd = new Command();
    registerManual(utilCmd);
    const manual = utilCmd.commands.find(c => c.name() === 'manual')!;
    const subNames = manual.commands.map(c => c.name());
    expect(subNames).toContain('check');
  });

  it('manual command has hook subcommand', () => {
    const utilCmd = new Command();
    registerManual(utilCmd);
    const manual = utilCmd.commands.find(c => c.name() === 'manual')!;
    const subNames = manual.commands.map(c => c.name());
    expect(subNames).toContain('hook');
  });

  it('generate subcommand has correct options', () => {
    const utilCmd = new Command();
    registerManual(utilCmd);
    const manual = utilCmd.commands.find(c => c.name() === 'manual')!;
    const generate = manual.commands.find(c => c.name() === 'generate')!;
    const optionLongs = generate.options.map(o => o.long);
    expect(optionLongs).toContain('--output');
    expect(optionLongs).toContain('--fresh');
    expect(optionLongs).toContain('--preview');
    expect(optionLongs).toContain('--no-llm');
  });

  it('check subcommand has no required arguments', () => {
    const utilCmd = new Command();
    registerManual(utilCmd);
    const manual = utilCmd.commands.find(c => c.name() === 'manual')!;
    const check = manual.commands.find(c => c.name() === 'check')!;
    expect(check.registeredArguments.length).toBe(0);
  });
});
