import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import type Database from 'better-sqlite3';
import type { ScheduledJob, JobRun, CronSchedulerOptions } from './types.js';
import { CronParser } from './CronParser.js';

const DEFAULT_TICK_INTERVAL = 60_000; // 60 seconds

export class CronScheduler extends EventEmitter {
  private readonly db: Database.Database;
  private readonly parser: CronParser;
  private readonly tickIntervalMs: number;
  private readonly instanceId: string;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private onExecute?: (toolName: string, toolInput: Record<string, unknown>) => Promise<unknown>;

  constructor(db: Database.Database, opts: CronSchedulerOptions = {}) {
    super();
    this.db = db;
    this.parser = new CronParser();
    this.tickIntervalMs = opts.tickIntervalMs ?? DEFAULT_TICK_INTERVAL;
    this.instanceId = opts.instanceId ?? randomUUID();
  }

  setExecutor(fn: (toolName: string, toolInput: Record<string, unknown>) => Promise<unknown>): void {
    this.onExecute = fn;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.tickTimer = setInterval(() => this._tick(), this.tickIntervalMs);
    this.emit('started');
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    // Release any locks held by this instance
    this.db.prepare('UPDATE scheduled_jobs SET lock_holder = NULL WHERE lock_holder = ?').run(this.instanceId);
    this.emit('stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  addJob(name: string, expression: string, toolName: string, toolInput?: Record<string, unknown>): ScheduledJob {
    // Validate expression
    if (!expression.startsWith('@once:') && !expression.startsWith('@interval:')) {
      this.parser.parse(expression);
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const nextRunAt = this.parser.getNextRun(expression, new Date()).toISOString();
    const inputJson = toolInput ? JSON.stringify(toolInput) : null;

    this.db.prepare(
      `INSERT INTO scheduled_jobs (id, name, expression, tool_name, tool_input, enabled, next_run_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(id, name, expression, toolName, inputJson, nextRunAt, now, now);

    return this._getJob(id)!;
  }

  removeJob(name: string): boolean {
    const job = this.db.prepare('SELECT id FROM scheduled_jobs WHERE name = ?').get(name) as any;
    if (!job) return false;

    const txn = this.db.transaction(() => {
      this.db.prepare('DELETE FROM job_runs WHERE job_id = ?').run(job.id);
      this.db.prepare('DELETE FROM scheduled_jobs WHERE id = ?').run(job.id);
    });
    txn();
    return true;
  }

  enableJob(name: string): void {
    this.db.prepare('UPDATE scheduled_jobs SET enabled = 1, updated_at = ? WHERE name = ?')
      .run(new Date().toISOString(), name);
  }

  disableJob(name: string): void {
    this.db.prepare('UPDATE scheduled_jobs SET enabled = 0, updated_at = ? WHERE name = ?')
      .run(new Date().toISOString(), name);
  }

  listJobs(): ScheduledJob[] {
    const rows = this.db.prepare('SELECT * FROM scheduled_jobs ORDER BY name').all() as any[];
    return rows.map(r => this._mapJob(r));
  }

  getJobRuns(jobName: string, limit = 20): JobRun[] {
    const rows = this.db.prepare(
      `SELECT jr.* FROM job_runs jr
       JOIN scheduled_jobs sj ON jr.job_id = sj.id
       WHERE sj.name = ?
       ORDER BY jr.started_at DESC
       LIMIT ?`
    ).all(jobName, limit) as any[];
    return rows.map(r => this._mapRun(r));
  }

  async tick(): Promise<void> {
    return this._tick();
  }

  private async _tick(): Promise<void> {
    const now = new Date();
    const nowIso = now.toISOString();

    // Find due jobs: enabled, no lock, next_run_at <= now
    const dueJobs = this.db.prepare(
      `SELECT * FROM scheduled_jobs
       WHERE enabled = 1
         AND lock_holder IS NULL
         AND next_run_at IS NOT NULL
         AND next_run_at <= ?`
    ).all(nowIso) as any[];

    for (const row of dueJobs) {
      // Acquire lock (optimistic)
      const updated = this.db.prepare(
        'UPDATE scheduled_jobs SET lock_holder = ? WHERE id = ? AND lock_holder IS NULL'
      ).run(this.instanceId, row.id);

      if (updated.changes === 0) continue; // Another instance grabbed it

      const job = this._mapJob(row);
      await this._executeJob(job, now);
    }
  }

  private async _executeJob(job: ScheduledJob, now: Date): Promise<void> {
    const runId = randomUUID();
    const startedAt = now.toISOString();

    this.db.prepare(
      `INSERT INTO job_runs (id, job_id, status, started_at) VALUES (?, ?, 'running', ?)`
    ).run(runId, job.id, startedAt);

    this.emit('job:start', { jobId: job.id, jobName: job.name, runId });

    let status: 'completed' | 'failed' = 'completed';
    let output: string | null = null;
    let error: string | null = null;

    try {
      if (this.onExecute) {
        const result = await this.onExecute(job.toolName, job.toolInput ?? {});
        output = typeof result === 'string' ? result : JSON.stringify(result);
      }
    } catch (err) {
      status = 'failed';
      error = err instanceof Error ? err.message : String(err);
    }

    const completedAt = new Date().toISOString();

    // Update run
    this.db.prepare(
      'UPDATE job_runs SET status = ?, completed_at = ?, output = ?, error = ? WHERE id = ?'
    ).run(status, completedAt, output, error, runId);

    // Compute next run and release lock
    let nextRunAt: string | null = null;
    if (this.parser.isOnce(job.expression)) {
      // One-shot jobs: disable after execution
      this.db.prepare(
        'UPDATE scheduled_jobs SET enabled = 0, lock_holder = NULL, last_run_at = ?, updated_at = ? WHERE id = ?'
      ).run(completedAt, completedAt, job.id);
    } else {
      try {
        nextRunAt = this.parser.getNextRun(job.expression, now).toISOString();
      } catch {
        nextRunAt = null;
      }
      this.db.prepare(
        'UPDATE scheduled_jobs SET lock_holder = NULL, last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?'
      ).run(completedAt, nextRunAt, completedAt, job.id);
    }

    this.emit('job:complete', { jobId: job.id, jobName: job.name, runId, status });
  }

  private _getJob(id: string): ScheduledJob | undefined {
    const row = this.db.prepare('SELECT * FROM scheduled_jobs WHERE id = ?').get(id) as any;
    if (!row) return undefined;
    return this._mapJob(row);
  }

  private _mapJob(row: any): ScheduledJob {
    return {
      id: row.id,
      name: row.name,
      expression: row.expression,
      toolName: row.tool_name,
      toolInput: row.tool_input ? JSON.parse(row.tool_input) : undefined,
      enabled: row.enabled === 1,
      lockHolder: row.lock_holder ?? null,
      lastRunAt: row.last_run_at ?? null,
      nextRunAt: row.next_run_at ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private _mapRun(row: any): JobRun {
    return {
      id: row.id,
      jobId: row.job_id,
      status: row.status,
      startedAt: row.started_at,
      completedAt: row.completed_at ?? null,
      output: row.output ?? null,
      error: row.error ?? null,
    };
  }
}
