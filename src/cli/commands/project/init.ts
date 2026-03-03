import { Command } from 'commander';
import { isGitRepo } from '../../../utils/git.js';
import chalk from 'chalk';
import { existsSync, mkdirSync, appendFileSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import pkgEnquirer from 'enquirer';
const { prompt } = pkgEnquirer;
import { StateManager } from '../../../core/StateManager.js';

/**
 * Generates a strict flat ESLint config (v9+) in the given directory if none exists.
 * Uses @eslint/js recommended rules and typescript-eslint strict rules.
 */
export function ensureEslintConfig(projectRoot: string): void {
  const eslintConfigPath = join(projectRoot, 'eslint.config.js');
  const eslintrcPath = join(projectRoot, '.eslintrc.js');
  const eslintrcJsonPath = join(projectRoot, '.eslintrc.json');
  const eslintrcYmlPath = join(projectRoot, '.eslintrc.yml');
  const eslintrcYamlPath = join(projectRoot, '.eslintrc.yaml');

  // Check for any existing ESLint config
  if (
    existsSync(eslintConfigPath) ||
    existsSync(eslintrcPath) ||
    existsSync(eslintrcJsonPath) ||
    existsSync(eslintrcYmlPath) ||
    existsSync(eslintrcYamlPath)
  ) {
    return;
  }

  const configContent = `import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': 'warn',
    },
  },
  {
    ignores: ['dist/**', 'node_modules/**', '**/*.test.ts'],
  }
);
`;

  writeFileSync(eslintConfigPath, configContent, 'utf-8');
}

export function registerInit(projectCmd: Command) {
  projectCmd
    .command('init')
    .description('Initialize a new SpecNode project')
    .option('--name <name>', 'Project name')
    .action(async (options) => {
      if (!isGitRepo()) {
        console.error(chalk.red('Error: Not inside a Git repository. SpecNode requires Git for version-controlled state tracking.'));
        process.exit(1);
      }

      const specnodeDir = join(process.cwd(), '.specnode');
      const dbPath = join(specnodeDir, 'state.db');

      // If DB already exists, check for an existing project
      if (existsSync(dbPath)) {
        const sm = new StateManager(dbPath);
        sm.initialize();
        const existing = sm.getProject();

        if (existing) {
          console.log(chalk.green(`Project already initialized: ${existing.name}`));
          sm.close();
          return;
        }

        // DB exists but has no project — fall through to create one
        let projectName = options.name;
        if (!projectName) {
          const response = await prompt<{ projectName: string }>({
            type: 'input',
            name: 'projectName',
            message: 'What is your project name?',
            validate: (value: string) => !!value.trim() || 'Project name is required'
          });
          projectName = response.projectName;
        }

        sm.createProject(projectName);
        sm.close();

        console.log(chalk.green(`Successfully initialized SpecNode project: ${projectName}`));
        return;
      }

      // No .specnode dir — create fresh
      if (!existsSync(specnodeDir)) {
        mkdirSync(specnodeDir);
      }

      let projectName = options.name;
      if (!projectName) {
        const response = await prompt<{ projectName: string }>({
          type: 'input',
          name: 'projectName',
          message: 'What is your project name?',
          validate: (value: string) => !!value.trim() || 'Project name is required'
        });
        projectName = response.projectName;
      }

      const sm = new StateManager(dbPath);
      sm.initialize();
      sm.createProject(projectName);
      sm.close();

      // Update .gitignore
      const gitignorePath = join(process.cwd(), '.gitignore');
      const ignoreEntry = '.specnode/';

      if (!existsSync(gitignorePath)) {
        appendFileSync(gitignorePath, ignoreEntry + '\n');
        console.log(chalk.blue('Created .gitignore and added .specnode/'));
      } else {
        const content = readFileSync(gitignorePath, 'utf-8');
        if (!content.includes(ignoreEntry)) {
          appendFileSync(gitignorePath, '\n' + ignoreEntry + '\n');
          console.log(chalk.blue('Added .specnode/ to .gitignore'));
        }
      }

      // Generate ESLint config if none exists
      ensureEslintConfig(process.cwd());

      console.log(chalk.green(`Successfully initialized SpecNode project: ${projectName}`));
    });
}
