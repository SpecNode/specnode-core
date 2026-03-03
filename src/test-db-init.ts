import { StateManager } from './core/StateManager.js';
import fs from 'fs';
import path from 'path';

const dbDir = path.join(process.cwd(), '.specnode');
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir);
}

const dbPath = path.join(dbDir, 'state.db');
const state = new StateManager(dbPath);

console.log('Initializing database...');
state.initialize();

const journalMode = state.getPragma('journal_mode');
const synchronous = state.getPragma('synchronous');

console.log(`Journal Mode: ${journalMode}`);
console.log(`Synchronous: ${synchronous}`);

const tables = ['projects', 'milestones', 'phases', 'dag_nodes', 'node_dependencies', 'action_ledger'];
tables.forEach(table => {
  const exists = state.tableExists(table);
  console.log(`Table '${table}' exists: ${exists}`);
});

state.close();
console.log('Verification complete.');
