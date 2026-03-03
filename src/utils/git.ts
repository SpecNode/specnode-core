import { execSync } from 'child_process';

/**
 * Checks if the current working directory is inside a Git repository.
 */
export function isGitRepo(): boolean {
  try {
    const result = execSync('git rev-parse --is-inside-work-tree', { stdio: ['ignore', 'pipe', 'ignore'] });
    return result.toString().trim() === 'true';
  } catch (error) {
    return false;
  }
}
