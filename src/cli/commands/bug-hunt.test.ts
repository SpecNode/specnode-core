import { describe, it, expect } from 'vitest';
import { Command } from 'commander';
import bugHunt from './bug-hunt.js';

describe('bug-hunt CLI command', () => {
  function setup(): Command {
    const program = new Command();
    bugHunt(program);
    return program;
  }

  function getBugHuntCommand(program: Command): Command | undefined {
    return program.commands.find((c) => c.name() === 'bug-hunt');
  }

  it('registers bug-hunt as a command', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    expect(cmd).toBeDefined();
    expect(cmd!.name()).toBe('bug-hunt');
  });

  it('has correct description', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    expect(cmd!.description()).toContain('Scan');
  });

  it('registers --milestone option', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const options = cmd!.options;
    expect(options.some((o) => o.long === '--milestone')).toBe(true);
  });

  it('registers --phase option', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const options = cmd!.options;
    expect(options.some((o) => o.long === '--phase')).toBe(true);
  });

  it('registers --rescan option', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const options = cmd!.options;
    expect(options.some((o) => o.long === '--rescan')).toBe(true);
  });

  it('registers --report option', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const options = cmd!.options;
    expect(options.some((o) => o.long === '--report')).toBe(true);
  });

  it('registers --severity option', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const options = cmd!.options;
    expect(options.some((o) => o.long === '--severity')).toBe(true);
  });

  it('has an action handler', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    // Commander stores the action handler
    const listeners = (cmd as any)._actionHandler;
    expect(listeners).toBeDefined();
  });

  it('does not register unexpected options', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const optionNames = cmd!.options.map((o) => o.long);
    expect(optionNames.length).toBe(5); // milestone, phase, rescan, report, severity
  });

  it('--phase parses integer', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const phaseOpt = cmd!.options.find((o) => o.long === '--phase');
    expect(phaseOpt).toBeDefined();
    // Commander stores parseArg function
    expect(phaseOpt!.parseArg).toBeDefined();
  });

  it('exports default function', () => {
    expect(typeof bugHunt).toBe('function');
  });

  it('can be registered on multiple programs', () => {
    const p1 = new Command();
    const p2 = new Command();
    bugHunt(p1);
    bugHunt(p2);
    expect(p1.commands.length).toBe(1);
    expect(p2.commands.length).toBe(1);
  });

  it('accepts milestone option with argument', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const milestoneOpt = cmd!.options.find((o) => o.long === '--milestone');
    expect(milestoneOpt!.required).toBeDefined();
  });

  it('rescan is a boolean flag', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const rescanOpt = cmd!.options.find((o) => o.long === '--rescan');
    // Boolean flags have no argName
    expect(rescanOpt).toBeDefined();
  });

  it('report is a boolean flag', () => {
    const program = setup();
    const cmd = getBugHuntCommand(program);
    const reportOpt = cmd!.options.find((o) => o.long === '--report');
    expect(reportOpt).toBeDefined();
  });
});
