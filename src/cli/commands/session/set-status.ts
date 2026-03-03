import { Command } from 'commander';
import { StateManager } from '../../../core/StateManager.js';
import chalk from 'chalk';
import { join } from 'path';
import { existsSync } from 'fs';

export function registerSetStatus(sessionCmd: Command) {
  sessionCmd
    .command('set-status <node-id> <status>')
    .description('Manually override the status of a DAG node')
    .action((nodeId, status) => {
      const validStatuses = ['pending', 'running', 'success', 'failed'];
      if (!validStatuses.includes(status.toLowerCase())) {
        console.error(chalk.red(`Invalid status. Must be one of: ${validStatuses.join(', ')}`));
        return;
      }

      const specnodeDir = join(process.cwd(), '.specnode');
      const dbPath = join(specnodeDir, 'state.db');

      if (!existsSync(dbPath)) {
        console.error(chalk.red('No SpecNode project found.'));
        return;
      }

      const sm = new StateManager(dbPath);

      try {
        // We'll use a simple check for ID prefix or full ID
        const nodes = sm.getDagNodes();
        const targetNode = nodes.find(n => n.id === nodeId || n.id.startsWith(nodeId));

        if (!targetNode) {
          console.error(chalk.red(`Node with ID or prefix "${nodeId}" not found.`));
          sm.close();
          return;
        }

        sm.setNodeStatus(targetNode.id, status.toLowerCase() as any);
        console.log(chalk.green(`Node ${targetNode.id} status updated to ${status.toUpperCase()}`));
      } catch (error) {
        console.error(chalk.red(`Failed to update status: ${error instanceof Error ? error.message : String(error)}`));
      } finally {
        sm.close();
      }
    });
}
