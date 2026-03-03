import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { SCHEMA } from '../schema.js';
import { CronScheduler } from './CronScheduler.js';

describe('CronScheduler', () => {
  let db: Database.Database;
  let scheduler: CronScheduler;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(SCHEMA);
    scheduler = new CronScheduler(db, { tickIntervalMs: 100 });
  });

  it('addJob creates a scheduled job', () => {
    const job = scheduler.addJob('test-job', '*/5 * * * *', 'test:tool');
    expect(job.name).toBe('test-job');
    expect(job.expression).toBe('*/5 * * * *');
    expect(job.toolName).toBe('test:tool');
    expect(job.enabled).toBe(true);
    expect(job.nextRunAt).toBeTruthy();
  });

  it('addJob with tool input', () => {
    const job = scheduler.addJob('input-job', '@hourly', 'test:tool', { key: 'value' });
    expect(job.toolInput).toEqual({ key: 'value' });
  });

  it('addJob validates cron expression', () => {
    expect(() => scheduler.addJob('bad', 'not-cron', 'test:tool')).toThrow();
  });

  it('addJob accepts @interval expressions', () => {
    const job = scheduler.addJob('interval-job', '@interval:30m', 'test:tool');
    expect(job.expression).toBe('@interval:30m');
  });

  it('addJob accepts @once expressions', () => {
    const job = scheduler.addJob('once-job', '@once:2030-01-01T00:00:00Z', 'test:tool');
    expect(job.expression).toBe('@once:2030-01-01T00:00:00Z');
  });

  it('removeJob deletes job and its runs', () => {
    scheduler.addJob('remove-me', '@hourly', 'test:tool');
    expect(scheduler.removeJob('remove-me')).toBe(true);
    expect(scheduler.listJobs()).toHaveLength(0);
  });

  it('removeJob returns false for missing job', () => {
    expect(scheduler.removeJob('nonexistent')).toBe(false);
  });

  it('enableJob and disableJob toggle enabled state', () => {
    scheduler.addJob('toggle-job', '@hourly', 'test:tool');
    scheduler.disableJob('toggle-job');
    expect(scheduler.listJobs()[0].enabled).toBe(false);
    scheduler.enableJob('toggle-job');
    expect(scheduler.listJobs()[0].enabled).toBe(true);
  });

  it('listJobs returns all jobs sorted by name', () => {
    scheduler.addJob('b-job', '@hourly', 'test:b');
    scheduler.addJob('a-job', '@hourly', 'test:a');
    const jobs = scheduler.listJobs();
    expect(jobs).toHaveLength(2);
    expect(jobs[0].name).toBe('a-job');
    expect(jobs[1].name).toBe('b-job');
  });

  it('tick executes due jobs', async () => {
    const executed: string[] = [];
    scheduler.setExecutor(async (toolName) => {
      executed.push(toolName);
      return { ok: true };
    });

    // Create a job with next_run_at in the past so it's immediately due
    const job = scheduler.addJob('due-job', '@hourly', 'test:execute');
    db.prepare('UPDATE scheduled_jobs SET next_run_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), job.id);

    await scheduler.tick();
    expect(executed).toEqual(['test:execute']);
  });

  it('tick records job runs', async () => {
    scheduler.setExecutor(async () => 'done');

    const job = scheduler.addJob('run-job', '@hourly', 'test:run');
    db.prepare('UPDATE scheduled_jobs SET next_run_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), job.id);

    await scheduler.tick();
    const runs = scheduler.getJobRuns('run-job');
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe('completed');
    expect(runs[0].output).toBe('done');
  });

  it('tick records failed job runs', async () => {
    scheduler.setExecutor(async () => { throw new Error('boom'); });

    const job = scheduler.addJob('fail-job', '@hourly', 'test:fail');
    db.prepare('UPDATE scheduled_jobs SET next_run_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), job.id);

    await scheduler.tick();
    const runs = scheduler.getJobRuns('fail-job');
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe('failed');
    expect(runs[0].error).toBe('boom');
  });

  it('tick skips disabled jobs', async () => {
    const executed: string[] = [];
    scheduler.setExecutor(async (t) => { executed.push(t); });

    const job = scheduler.addJob('disabled-job', '@hourly', 'test:skip');
    scheduler.disableJob('disabled-job');
    db.prepare('UPDATE scheduled_jobs SET next_run_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), job.id);

    await scheduler.tick();
    expect(executed).toHaveLength(0);
  });

  it('tick uses lock_holder to prevent double execution', async () => {
    scheduler.setExecutor(async () => 'ok');

    const job = scheduler.addJob('locked-job', '@hourly', 'test:lock');
    db.prepare('UPDATE scheduled_jobs SET next_run_at = ?, lock_holder = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), 'other-instance', job.id);

    await scheduler.tick();
    // Should not execute since another instance holds the lock
    expect(scheduler.getJobRuns('locked-job')).toHaveLength(0);
  });

  it('@once jobs are disabled after execution', async () => {
    scheduler.setExecutor(async () => 'once');

    const job = scheduler.addJob('once-run', '@once:2020-01-01T00:00:00Z', 'test:once');
    db.prepare('UPDATE scheduled_jobs SET next_run_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), job.id);

    await scheduler.tick();
    const jobs = scheduler.listJobs();
    expect(jobs[0].enabled).toBe(false);
  });

  it('emits job:start and job:complete events', async () => {
    const events: string[] = [];
    scheduler.on('job:start', () => events.push('start'));
    scheduler.on('job:complete', () => events.push('complete'));
    scheduler.setExecutor(async () => 'ok');

    const job = scheduler.addJob('event-job', '@hourly', 'test:event');
    db.prepare('UPDATE scheduled_jobs SET next_run_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), job.id);

    await scheduler.tick();
    expect(events).toEqual(['start', 'complete']);
  });

  it('start and stop control the scheduler', () => {
    expect(scheduler.isRunning()).toBe(false);
    scheduler.start();
    expect(scheduler.isRunning()).toBe(true);
    scheduler.stop();
    expect(scheduler.isRunning()).toBe(false);
  });

  it('stop releases locks held by this instance', () => {
    const job = scheduler.addJob('lock-release', '@hourly', 'test:lr');
    // Simulate this instance holding a lock
    db.prepare('UPDATE scheduled_jobs SET lock_holder = ? WHERE id = ?')
      .run((scheduler as any).instanceId, job.id);

    scheduler.start();
    scheduler.stop();

    const row = db.prepare('SELECT lock_holder FROM scheduled_jobs WHERE id = ?').get(job.id) as any;
    expect(row.lock_holder).toBeNull();
  });
});
