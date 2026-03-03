/**
 * sn util — Utility commands.
 *
 * Subcommands:
 *   sn util doctor         — Connectivity and performance diagnostics
 *   sn util help           — Show available commands and usage guide
 *   sn util profile        — Switch model profile (quality/balanced/budget)
 *   sn util update         — Update SpecNode to latest version
 *   sn util manual         — Generate and check code-coupled documentation (generate, check, hook)
 *   sn util tests          — Run project test suite
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { registerDoctor } from './util/doctor.js';
import { registerManual } from './util/manual.js';

export default function util(program: Command): void {
  const utilCmd = program
    .command('util')
    .description('Utility commands — doctor, help, profile, update');

  registerDoctor(utilCmd);
  registerManual(utilCmd);

  // Stubs
  utilCmd
    .command('help')
    .description('Show available commands and usage guide')
    .action(() => {
      console.log(chalk.yellow('sn util help — not yet implemented. Coming in a future phase.'));
    });

  utilCmd
    .command('profile')
    .description('Switch model profile (quality/balanced/budget)')
    .action(() => {
      console.log(chalk.yellow('sn util profile — not yet implemented. Coming in a future phase.'));
    });

  utilCmd
    .command('update')
    .description('Update SpecNode to latest version')
    .action(() => {
      console.log(chalk.yellow('sn util update — not yet implemented. Coming in a future phase.'));
    });

  utilCmd
    .command('tests')
    .description('Run project test suite')
    .action(() => {
      console.log(chalk.yellow('sn util tests — not yet implemented. Coming in a future phase.'));
    });
}
