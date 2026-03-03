import { execSync } from 'child_process';

/**
 * SnapshotService manages wave-indexed git stashes for deterministic rollback points.
 *
 * Anti-pattern avoided: Never uses `git stash pop` — always `apply` then explicit `drop`
 * to prevent merge conflict data loss.
 */
export class SnapshotService {
  private readonly projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
  }

  /**
   * Creates a wave-indexed stash snapshot including untracked files.
   * If the working directory is clean, logs a warning but does not fail.
   */
  async createSnapshot(waveId: string): Promise<void> {
    const label = `spn-snapshot-wave-${waveId}`;
    try {
      // Check if there's anything to stash
      const status = this.exec('git status --porcelain');
      if (!status.trim()) {
        console.warn(`[SnapshotService] Working directory is clean for wave ${waveId} — no snapshot needed.`);
        return;
      }
      // -u includes untracked files in the stash
      this.exec(`git stash push -m "${label}" -u`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`[SnapshotService] Failed to create snapshot for wave ${waveId}: ${message}`);
    }
  }

  /**
   * Restores a wave snapshot by:
   * 1. git reset --hard (clear tracked modifications)
   * 2. git clean -fd (remove untracked files and directories)
   * 3. Find the stash by wave ID and apply it
   *
   * Does NOT drop the stash automatically — caller must call dropSnapshot after confirmation.
   */
  async restoreSnapshot(waveId: string): Promise<void> {
    try {
      // Step 1: reset tracked files
      this.exec('git reset --hard');
      // Step 2: remove untracked files and directories
      this.exec('git clean -fd');
      // Step 3: find stash by wave ID
      const index = this.findStashIndex(waveId);
      if (index === null) {
        throw new Error(`No stash found for wave ${waveId}`);
      }
      // Step 4: apply (not pop — keeps the stash entry intact until explicitly dropped)
      this.exec(`git stash apply stash@{${index}}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`[SnapshotService] Failed to restore snapshot for wave ${waveId}: ${message}`);
    }
  }

  /**
   * Drops the stash entry for the given wave ID after successful confirmation.
   */
  async dropSnapshot(waveId: string): Promise<void> {
    try {
      const index = this.findStashIndex(waveId);
      if (index === null) {
        console.warn(`[SnapshotService] No stash found to drop for wave ${waveId} — skipping.`);
        return;
      }
      this.exec(`git stash drop stash@{${index}}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`[SnapshotService] Failed to drop snapshot for wave ${waveId}: ${message}`);
    }
  }

  /**
   * Returns all stash entries that belong to SpecNode snapshots (spn-snapshot-*).
   */
  async listSnapshots(): Promise<string[]> {
    try {
      const output = this.exec('git stash list');
      return output
        .split('\n')
        .filter(line => line.includes('spn-snapshot'))
        .map(line => line.trim());
    } catch {
      return [];
    }
  }

  /**
   * Finds the numeric stash index matching a given wave ID.
   * Returns null if not found.
   */
  private findStashIndex(waveId: string): number | null {
    const label = `spn-snapshot-wave-${waveId}`;
    const output = this.exec('git stash list');
    const lines = output.split('\n');
    for (const line of lines) {
      if (line.includes(label)) {
        // Format: "stash@{0}: On main: spn-snapshot-wave-1"
        const match = /stash@\{(\d+)\}/.exec(line);
        if (match) {
          return parseInt(match[1], 10);
        }
      }
    }
    return null;
  }

  /**
   * Executes a shell command synchronously in the project root.
   */
  private exec(command: string): string {
    try {
      return execSync(command, {
        cwd: this.projectRoot,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'stderr' in err) {
        const stderr = (err as { stderr: Buffer | string }).stderr;
        throw new Error(stderr ? stderr.toString().trim() : String(err));
      }
      throw err;
    }
  }
}
