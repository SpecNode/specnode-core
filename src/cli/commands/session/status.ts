import { Command } from 'commander';
import { StateManager } from '../../../core/StateManager.js';
import chalk from 'chalk';
import { join } from 'path';
import { existsSync } from 'fs';
import Table from 'cli-table3';

export function registerStatus(sessionCmd: Command) {
  sessionCmd
    .command('status')
    .description('Show the current project status and DAG progress')
    .action(() => {
      const specnodeDir = join(process.cwd(), '.specnode');
      const dbPath = join(specnodeDir, 'state.db');

      if (!existsSync(dbPath)) {
        console.error(chalk.red('No SpecNode project found in this directory. Run "sn project init" first.'));
        return;
      }

      const sm = new StateManager(dbPath);
      const project = sm.getProject();

      if (!project) {
        console.error(chalk.red('Project not found in database.'));
        sm.close();
        return;
      }

      console.log(chalk.bold(`\nProject: ${project.name}`));
      console.log(chalk.dim(`Initialized: ${project.created_at}\n`));

      const nodes = sm.getDagNodes();
      if (nodes.length === 0) {
        console.log(chalk.yellow('No tasks planned yet. Run "sn phase plan" to generate a DAG.\n'));
      } else {
        const table = new Table({
          head: ['ID', 'Task Name', 'Status', 'Retries'],
          colWidths: [10, 40, 15, 10]
        });

        nodes.forEach(node => {
          let statusColor = chalk.white;
          if (node.status === 'success') statusColor = chalk.green;
          if (node.status === 'failed') statusColor = chalk.red;
          if (node.status === 'running') statusColor = chalk.blue;

          table.push([
            node.id.substring(0, 8),
            node.name,
            statusColor(node.status.toUpperCase()),
            node.retry_count.toString()
          ]);
        });

        console.log(table.toString());
        console.log('');
      }

      sm.close();
    });
}
