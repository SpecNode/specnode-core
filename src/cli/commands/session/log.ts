import { Command } from 'commander';
import { StateManager } from '../../../core/StateManager.js';
import chalk from 'chalk';
import { join } from 'path';
import { existsSync } from 'fs';

export function registerLog(sessionCmd: Command) {
  sessionCmd
    .command('log')
    .description('Show the detailed history of actions and API calls')
    .option('-l, --limit <number>', 'Number of logs to show', '20')
    .action((options) => {
      const specnodeDir = join(process.cwd(), '.specnode');
      const dbPath = join(specnodeDir, 'state.db');

      if (!existsSync(dbPath)) {
        console.error(chalk.red('No SpecNode project found.'));
        return;
      }

      const sm = new StateManager(dbPath);
      const logs = sm.getActionLogs();
      const limit = parseInt(options.limit, 10);

      if (logs.length === 0) {
        console.log(chalk.yellow('No logs recorded yet.'));
      } else {
        console.log(chalk.bold(`
Recent Actions (Last ${Math.min(limit, logs.length)}):
`));

        logs.slice(0, limit).forEach(log => {
          const timestamp = chalk.dim(`[${log.timestamp}]`);
          let level = log.level.toUpperCase();
          if (level === 'INFO') level = chalk.blue(level);
          if (level === 'WARN') level = chalk.yellow(level);
          if (level === 'ERROR') level = chalk.red(level);

          const nodeId = log.node_id ? chalk.cyan(` <${log.node_id.substring(0, 8)}>`) : '';

          console.log(`${timestamp} ${level}${nodeId}: ${log.message}`);
          if (log.metadata) {
            console.log(chalk.dim(`  Metadata: ${log.metadata}`));
          }
        });
        console.log('');
      }

      sm.close();
    });
}
