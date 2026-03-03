import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FrameworkDetector } from './FrameworkDetector.js';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const tmpDir = join(os.tmpdir(), 'sn-fw-detect-test-' + Date.now());

function setupProject(files: Record<string, string>) {
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    const fullPath = join(tmpDir, path);
    mkdirSync(join(fullPath, '..'), { recursive: true });
    writeFileSync(fullPath, content, 'utf-8');
  }
}

describe('FrameworkDetector', () => {
  beforeEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('detects Express from package.json', async () => {
    setupProject({
      'package.json': JSON.stringify({
        dependencies: { express: '^4.18.0' },
      }),
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('express');
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.evidence.length).toBeGreaterThan(0);
  });

  it('detects NestJS from package.json', async () => {
    setupProject({
      'package.json': JSON.stringify({
        dependencies: { '@nestjs/core': '^10.0.0', '@nestjs/common': '^10.0.0' },
      }),
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('nestjs');
  });

  it('detects Next.js from config file', async () => {
    setupProject({
      'package.json': JSON.stringify({ dependencies: { next: '^14.0.0' } }),
      'next.config.js': 'module.exports = {};',
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('nextjs');
  });

  it('detects Fastify from package.json', async () => {
    setupProject({
      'package.json': JSON.stringify({
        dependencies: { fastify: '^4.0.0' },
      }),
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('fastify');
  });

  it('detects Spring from pom.xml', async () => {
    setupProject({
      'pom.xml': '<project></project>',
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('spring');
  });

  it('detects Django from manage.py', async () => {
    setupProject({
      'manage.py': '#!/usr/bin/env python',
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('django');
  });

  it('returns unknown for empty project', async () => {
    setupProject({});
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('unknown');
    expect(result.confidence).toBe(0);
  });

  it('returns unknown for unrecognized project', async () => {
    setupProject({
      'package.json': JSON.stringify({ dependencies: { 'some-lib': '1.0.0' } }),
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('unknown');
  });

  it('detects from import patterns in source files', async () => {
    setupProject({
      'package.json': JSON.stringify({}),
      'src/app.ts': "import express from 'express';\nconst app = express();",
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('express');
  });

  it('detectAll returns multiple frameworks', async () => {
    setupProject({
      'package.json': JSON.stringify({
        dependencies: { express: '^4.0.0', next: '^14.0.0' },
      }),
      'next.config.js': 'module.exports = {};',
    });
    const detector = new FrameworkDetector();
    const results = await detector.detectAll(tmpDir);
    expect(results.length).toBeGreaterThanOrEqual(2);
    const frameworks = results.map(r => r.framework);
    expect(frameworks).toContain('nextjs');
    expect(frameworks).toContain('express');
  });

  it('prefers higher-confidence detection', async () => {
    setupProject({
      'package.json': JSON.stringify({
        dependencies: { next: '^14.0.0', express: '^4.0.0' },
      }),
      'next.config.js': 'module.exports = {};',
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    // Next.js should win because it has both dep + config file
    expect(result.framework).toBe('nextjs');
  });

  it('handles malformed package.json gracefully', async () => {
    setupProject({
      'package.json': 'not valid json',
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('unknown');
  });

  it('detects Koa from package.json', async () => {
    setupProject({
      'package.json': JSON.stringify({ dependencies: { koa: '^2.0.0' } }),
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('koa');
  });

  it('detects Rails from Gemfile', async () => {
    setupProject({
      'Gemfile': 'source "https://rubygems.org"\ngem "rails", "~> 7.0"',
    });
    const detector = new FrameworkDetector();
    const result = await detector.detect(tmpDir);
    expect(result.framework).toBe('rails');
  });
});
