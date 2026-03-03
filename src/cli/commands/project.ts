/**
 * sn project — Project lifecycle management.
 *
 * Subcommands:
 *   sn project init      — Initialize a new SpecNode project
 *   sn project connect   — Configure API keys and verify connectivity
 *   sn project map       — Scan and display a compressed codebase representation
 *   sn project reset     — Wipe the SpecNode state database
 *   sn project new       — Create a new project with deep context gathering
 *   sn project progress  — Check project progress and route to next action
 *   sn project settings  — Configure project settings
 *   sn project health    — Run project health diagnostics
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { registerInit } from './project/init.js';
import { registerConnect } from './project/connect.js';
import { registerMap } from './project/map.js';
import { registerReset } from './project/reset.js';
import { registerNew } from './project/new.js';

export default function project(program: Command): void {
  const projectCmd = program
    .command('project')
    .description('Project lifecycle — init, connect, map, reset');

  registerInit(projectCmd);
  registerConnect(projectCmd);
  registerMap(projectCmd);
  registerReset(projectCmd);

  registerNew(projectCmd);

  projectCmd
    .command('progress')
    .description('Check project progress and route to next action')
    .action(() => {
      console.log(chalk.yellow('sn project progress — not yet implemented. Coming in a future phase.'));
    });

  projectCmd
    .command('settings')
    .description('Configure project settings')
    .action(() => {
      console.log(chalk.yellow('sn project settings — not yet implemented. Coming in a future phase.'));
    });

  projectCmd
    .command('health')
    .description('Run project health diagnostics')
    .action(() => {
      console.log(chalk.yellow('sn project health — not yet implemented. Coming in a future phase.'));
    });
}
