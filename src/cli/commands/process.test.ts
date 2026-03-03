import { describe, it, expect } from 'vitest';
import { Command } from 'commander';
import processCmd from './process.js';

describe('process CLI command', () => {
  function setup(): Command {
    const program = new Command();
    processCmd(program);
    return program;
  }

  function getProcessCommand(program: Command): Command | undefined {
    return program.commands.find((c) => c.name() === 'process');
  }

  function getSubcommand(program: Command, name: string): Command | undefined {
    const processCommand = getProcessCommand(program);
    return processCommand?.commands.find((c) => c.name() === name);
  }

  it('registers process as a subcommand', () => {
    const program = setup();
    const cmd = getProcessCommand(program);
    expect(cmd).toBeDefined();
    expect(cmd!.name()).toBe('process');
  });

  it('registers create subcommand with name argument', () => {
    const program = setup();
    const createCmd = getSubcommand(program, 'create');
    expect(createCmd).toBeDefined();
    // Commander stores args in _args
    const args = (createCmd as unknown as { _args: Array<{ _name: string }> })._args;
    expect(args.some((a) => a._name === 'name')).toBe(true);
  });

  it('registers resume subcommand with name argument', () => {
    const program = setup();
    const resumeCmd = getSubcommand(program, 'resume');
    expect(resumeCmd).toBeDefined();
    const args = (resumeCmd as unknown as { _args: Array<{ _name: string }> })._args;
    expect(args.some((a) => a._name === 'name')).toBe(true);
  });

  it('registers status subcommand with optional name', () => {
    const program = setup();
    const statusCmd = getSubcommand(program, 'status');
    expect(statusCmd).toBeDefined();
    const args = (statusCmd as unknown as { _args: Array<{ _name: string; required: boolean }> })._args;
    expect(args.some((a) => a._name === 'name')).toBe(true);
  });

  it('registers list subcommand with --json flag', () => {
    const program = setup();
    const listCmd = getSubcommand(program, 'list');
    expect(listCmd).toBeDefined();
    const options = listCmd!.options;
    expect(options.some((o) => o.long === '--json')).toBe(true);
  });

  it('create has --description and --auto-approve options', () => {
    const program = setup();
    const createCmd = getSubcommand(program, 'create');
    expect(createCmd).toBeDefined();
    const options = createCmd!.options;
    expect(options.some((o) => o.long === '--description')).toBe(true);
    expect(options.some((o) => o.long === '--auto-approve')).toBe(true);
  });

  it('resume has --force and --skip-step options', () => {
    const program = setup();
    const resumeCmd = getSubcommand(program, 'resume');
    expect(resumeCmd).toBeDefined();
    const options = resumeCmd!.options;
    expect(options.some((o) => o.long === '--force')).toBe(true);
    expect(options.some((o) => o.long === '--skip-step')).toBe(true);
  });

  it('has exactly 4 subcommands', () => {
    const program = setup();
    const processCommand = getProcessCommand(program);
    expect(processCommand!.commands).toHaveLength(4);
  });
});
