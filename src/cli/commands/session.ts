/**
 * sn session — Session management.
 *
 * Subcommands:
 *   sn session status          — Show project status and DAG progress
 *   sn session log [-l N]      — Show detailed action/API call history
 *   sn session set-status <id> <status> — Override a DAG node's status
 *   sn session pause           — Create context handoff when pausing work
 *   sn session resume          — Resume work from previous session
 *   sn session debug            — Systematic debugging with persistent state
 *   sn session quick            — Execute a quick task with GSD guarantees
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { registerStatus } from './session/status.js';
import { registerLog } from './session/log.js';
import { registerSetStatus } from './session/set-status.js';

export default function session(program: Command): void {
  const sessionCmd = program
    .command('session')
    .description('Session management — status, log, pause, resume, debug');

  registerStatus(sessionCmd);
  registerLog(sessionCmd);
  registerSetStatus(sessionCmd);

  // Stubs
  sessionCmd
    .command('pause')
    .description('Create context handoff when pausing work mid-phase')
    .action(() => {
      console.log(chalk.yellow('sn session pause — not yet implemented. Coming in a future phase.'));
    });

  sessionCmd
    .command('resume')
    .description('Resume work from previous session with full context restoration')
    .action(() => {
      console.log(chalk.yellow('sn session resume — not yet implemented. Coming in a future phase.'));
    });

  sessionCmd
    .command('debug')
    .description('Systematic debugging with persistent state across context resets')
    .action(() => {
      console.log(chalk.yellow('sn session debug — not yet implemented. Coming in a future phase.'));
    });

  sessionCmd
    .command('quick')
    .description('Execute a quick task with GSD guarantees')
    .action(() => {
      console.log(chalk.yellow('sn session quick — not yet implemented. Coming in a future phase.'));
    });
}
