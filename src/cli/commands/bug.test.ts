import { describe, it, expect } from 'vitest';
import { Command } from 'commander';
import bug from './bug.js';

describe('bug CLI command', () => {
  function setup(): Command {
    const program = new Command();
    bug(program);
    return program;
  }

  function getBugCommand(program: Command): Command | undefined {
    return program.commands.find((c) => c.name() === 'bug');
  }

  function getSubcommand(program: Command, name: string): Command | undefined {
    const bugCommand = getBugCommand(program);
    return bugCommand?.commands.find((c) => c.name() === name);
  }

  it('registers bug as a parent command', () => {
    const program = setup();
    const cmd = getBugCommand(program);
    expect(cmd).toBeDefined();
    expect(cmd!.name()).toBe('bug');
  });

  it('has correct description', () => {
    const program = setup();
    const cmd = getBugCommand(program);
    expect(cmd!.description()).toContain('Bug tracking');
  });

  it('registers list subcommand', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'list');
    expect(cmd).toBeDefined();
  });

  it('list has --resolved flag', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'list');
    expect(cmd!.options.some((o) => o.long === '--resolved')).toBe(true);
  });

  it('list has --category option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'list');
    expect(cmd!.options.some((o) => o.long === '--category')).toBe(true);
  });

  it('list has --severity option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'list');
    expect(cmd!.options.some((o) => o.long === '--severity')).toBe(true);
  });

  it('list has --json flag', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'list');
    expect(cmd!.options.some((o) => o.long === '--json')).toBe(true);
  });

  it('registers show subcommand with id argument', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'show');
    expect(cmd).toBeDefined();
    const args = (cmd as unknown as { _args: Array<{ _name: string }> })._args;
    expect(args.some((a) => a._name === 'id')).toBe(true);
  });

  it('registers add subcommand', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'add');
    expect(cmd).toBeDefined();
  });

  it('add has required --title option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'add');
    expect(cmd!.options.some((o) => o.long === '--title')).toBe(true);
  });

  it('add has required --severity option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'add');
    expect(cmd!.options.some((o) => o.long === '--severity')).toBe(true);
  });

  it('add has --category option with default', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'add');
    const catOpt = cmd!.options.find((o) => o.long === '--category');
    expect(catOpt).toBeDefined();
    expect(catOpt!.defaultValue).toBe('integration');
  });

  it('registers update subcommand with id argument', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'update');
    expect(cmd).toBeDefined();
    const args = (cmd as unknown as { _args: Array<{ _name: string }> })._args;
    expect(args.some((a) => a._name === 'id')).toBe(true);
  });

  it('update has --status option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'update');
    expect(cmd!.options.some((o) => o.long === '--status')).toBe(true);
  });

  it('registers resolve subcommand with id argument', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'resolve');
    expect(cmd).toBeDefined();
    const args = (cmd as unknown as { _args: Array<{ _name: string }> })._args;
    expect(args.some((a) => a._name === 'id')).toBe(true);
  });

  it('resolve has --phase option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'resolve');
    expect(cmd!.options.some((o) => o.long === '--phase')).toBe(true);
  });

  it('resolve has --commit option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'resolve');
    expect(cmd!.options.some((o) => o.long === '--commit')).toBe(true);
  });

  it('registers close subcommand with id argument', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'close');
    expect(cmd).toBeDefined();
    const args = (cmd as unknown as { _args: Array<{ _name: string }> })._args;
    expect(args.some((a) => a._name === 'id')).toBe(true);
  });

  it('close has required --wont-fix option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'close');
    expect(cmd!.options.some((o) => o.long === '--wont-fix')).toBe(true);
  });

  it('registers stats subcommand', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'stats');
    expect(cmd).toBeDefined();
  });

  it('stats has --milestone and --json options', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'stats');
    expect(cmd!.options.some((o) => o.long === '--milestone')).toBe(true);
    expect(cmd!.options.some((o) => o.long === '--json')).toBe(true);
  });

  it('registers search subcommand with query argument', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'search');
    expect(cmd).toBeDefined();
    const args = (cmd as unknown as { _args: Array<{ _name: string }> })._args;
    expect(args.some((a) => a._name === 'query')).toBe(true);
  });

  it('registers triage subcommand', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'triage');
    expect(cmd).toBeDefined();
  });

  it('triage has --batch-size option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'triage');
    expect(cmd!.options.some((o) => o.long === '--batch-size')).toBe(true);
  });

  it('registers link subcommand with id argument', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'link');
    expect(cmd).toBeDefined();
    const args = (cmd as unknown as { _args: Array<{ _name: string }> })._args;
    expect(args.some((a) => a._name === 'id')).toBe(true);
  });

  it('link has required --phase option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'link');
    expect(cmd!.options.some((o) => o.long === '--phase')).toBe(true);
  });

  it('registers trend subcommand', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'trend');
    expect(cmd).toBeDefined();
  });

  it('trend has --json option', () => {
    const program = setup();
    const cmd = getSubcommand(program, 'trend');
    expect(cmd!.options.some((o) => o.long === '--json')).toBe(true);
  });

  it('has exactly 11 subcommands', () => {
    const program = setup();
    const bugCmd = getBugCommand(program);
    expect(bugCmd!.commands.length).toBe(11);
  });

  it('exports default function', () => {
    expect(typeof bug).toBe('function');
  });
});
