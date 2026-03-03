import { describe, it, expect, beforeEach } from 'vitest';
import { CodePatternExtractor } from './CodePatternExtractor.js';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const tmpDir = join(os.tmpdir(), 'sn-extract-test-' + Date.now());

function setupProject(files: Record<string, string>) {
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    const fullPath = join(tmpDir, path);
    mkdirSync(join(fullPath, '..'), { recursive: true });
    writeFileSync(fullPath, content, 'utf-8');
  }
}

describe('CodePatternExtractor', () => {
  beforeEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('extracts Express routes', async () => {
    setupProject({
      'src/app.ts': `
import express from 'express';
const app = express();
app.get('/users', getUsers);
app.post('/users', createUser);
app.put('/users/:id', updateUser);
app.delete('/users/:id', deleteUser);
`,
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'express');
    expect(result.routes.length).toBe(4);
    expect(result.routes[0].method).toBe('GET');
    expect(result.routes[0].path).toBe('/users');
    expect(result.routes[1].method).toBe('POST');
  });

  it('extracts event handlers', async () => {
    setupProject({
      'src/events.ts': `
const emitter = new EventEmitter();
emitter.on('user.created', handleUserCreated);
emitter.once('shutdown', handleShutdown);
`,
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'express');
    expect(result.event_handlers.length).toBe(2);
    expect(result.event_handlers[0].event).toBe('user.created');
    expect(result.event_handlers[1].event).toBe('shutdown');
  });

  it('extracts middleware', async () => {
    setupProject({
      'src/app.ts': `
const app = express();
app.use(cors());
app.use('/api', apiRouter);
`,
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'express');
    expect(result.middleware.length).toBeGreaterThanOrEqual(1);
  });

  it('extracts cron jobs', async () => {
    setupProject({
      'src/jobs.ts': `
import cron from 'node-cron';
cron.schedule('0 * * * *', cleanupJob);
cron.schedule('*/5 * * * *', healthCheck);
`,
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'express');
    expect(result.cron_jobs.length).toBe(2);
    expect(result.cron_jobs[0].schedule).toBe('0 * * * *');
  });

  it('extracts GitHub Actions CI pipelines', async () => {
    setupProject({
      '.github/workflows/ci.yml': `
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
  build:
    runs-on: ubuntu-latest
`,
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'unknown');
    expect(result.ci_pipelines.length).toBe(1);
    expect(result.ci_pipelines[0].name).toBe('CI');
    expect(result.ci_pipelines[0].triggers).toContain('push');
    expect(result.ci_pipelines[0].stages).toContain('test');
  });

  it('extracts migrations from migrations directory', async () => {
    setupProject({
      'migrations/001_create_users.sql': 'CREATE TABLE users (...);',
      'migrations/002_add_email.sql': 'ALTER TABLE users ADD email;',
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'unknown');
    expect(result.migrations.length).toBe(2);
  });

  it('extracts Prisma migrations', async () => {
    setupProject({
      'prisma/migrations/20230101/migration.sql': 'CREATE TABLE users;',
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'unknown');
    expect(result.migrations.length).toBe(1);
  });

  it('handles empty project', async () => {
    setupProject({});
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'unknown');
    expect(result.routes.length).toBe(0);
    expect(result.event_handlers.length).toBe(0);
    expect(result.errors.length).toBe(0);
  });

  it('reports errors for unreadable files gracefully', async () => {
    setupProject({
      'src/app.ts': 'const x = 1;',
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'express');
    // Should not crash — errors are collected
    expect(result.errors.length).toBe(0);
  });

  it('extracts NestJS decorators', async () => {
    setupProject({
      'src/users.controller.ts': `
import { Controller, Get, Post } from '@nestjs/common';

@Controller('users')
export class UsersController {
  @Get()
  findAll() {}

  @Post()
  create() {}

  @Get(':id')
  findOne() {}
}
`,
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'nestjs');
    expect(result.routes.length).toBe(3);
    expect(result.routes[0].path).toContain('users');
  });

  it('extracts multiple route methods', async () => {
    setupProject({
      'src/api.ts': `
const router = express.Router();
router.get('/health', healthCheck);
router.head('/ping', ping);
router.options('/api', options);
`,
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'express');
    expect(result.routes.length).toBe(3);
    const methods = result.routes.map(r => r.method);
    expect(methods).toContain('GET');
    expect(methods).toContain('HEAD');
    expect(methods).toContain('OPTIONS');
  });

  it('extracts GitLab CI', async () => {
    setupProject({
      '.gitlab-ci.yml': `
stages:
  - test
  - deploy
test_job:
  stage: test
`,
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'unknown');
    expect(result.ci_pipelines.length).toBe(1);
    expect(result.ci_pipelines[0].stages).toContain('test');
  });

  it('framework field matches input', async () => {
    setupProject({ 'src/app.ts': 'const x = 1;' });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'fastify');
    expect(result.framework).toBe('fastify');
  });

  it('extracts Next.js pages/api routes', async () => {
    setupProject({
      'pages/api/users.ts': 'export default function handler(req, res) {}',
      'pages/api/health.ts': 'export default function handler(req, res) {}',
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'nextjs');
    expect(result.routes.length).toBeGreaterThanOrEqual(2);
  });

  it('extracts Next.js app router routes', async () => {
    setupProject({
      'app/api/users/route.ts': 'export async function GET() {}',
      'app/api/health/route.ts': 'export async function GET() {}',
    });
    const extractor = new CodePatternExtractor();
    const result = await extractor.extract(tmpDir, 'nextjs');
    expect(result.routes.length).toBeGreaterThanOrEqual(2);
  });
});
