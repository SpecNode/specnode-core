import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync, rmSync } from 'fs';
import { join } from 'path';
import pkgEnquirer from 'enquirer';
const { prompt } = pkgEnquirer;

export function registerReset(projectCmd: Command) {
  projectCmd
    .command('reset')
    .description('Wipe the SpecNode state database')
    .action(async () => {
      const specnodeDir = join(process.cwd(), '.specnode');

      if (!existsSync(specnodeDir)) {
        console.log(chalk.yellow('No .specnode directory found. Nothing to reset.'));
        return;
      }

      const confirm = await prompt<{ confirmed: boolean }>({
        type: 'confirm',
        name: 'confirmed',
        message: chalk.red('Are you sure you want to wipe the local state? This cannot be undone.'),
        initial: false
      });

      if (confirm.confirmed) {
        try {
          rmSync(specnodeDir, { recursive: true, force: true });
          console.log(chalk.green('Successfully wiped .specnode directory.'));
        } catch (error) {
          console.error(chalk.red(`Error during reset: ${error instanceof Error ? error.message : String(error)}`));
        }
      } else {
        console.log(chalk.yellow('Reset cancelled.'));
      }
    });
}
