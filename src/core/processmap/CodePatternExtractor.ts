/**
 * CodePatternExtractor — AST-based extraction of routes, handlers, middleware, events, cron, CI/CD.
 *
 * Framework-specific strategies:
 *   - Express/Fastify/Koa: app.get(), router.route() call expressions
 *   - NestJS: @Controller, @Get, @Post decorators
 *   - Next.js: File-based routing from pages/api/ or app/route.ts
 *   - Generic: EventEmitter.on(), cron.schedule(), middleware chains
 *
 * Also extracts: DB migrations, CI/CD pipelines (YAML), Dockerfiles.
 */

import ts from 'typescript';
import { readFileSync, existsSync } from 'node:fs';
import { join, relative, basename, dirname } from 'node:path';
import yaml from 'js-yaml';
import { FileScanner } from '../mapper/FileScanner.js';
import { extractCallExpressions } from '../mapper/SymbolExtractor.js';
import type {
  FrameworkId,
  ExtractionResult,
  RouteInfo,
  EventHandlerInfo,
  CronJobInfo,
  MiddlewareInfo,
  MigrationInfo,
  CiPipelineInfo,
} from './types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'all']);
const NEST_DECORATORS = new Set(['Get', 'Post', 'Put', 'Patch', 'Delete', 'Head', 'Options', 'All']);
const EVENT_OBJECTS = new Set(['on', 'once', 'addListener', 'addEventListener']);
const CRON_CALLERS = new Set(['schedule', 'cron']);

function detectScriptKind(filePath: string): ts.ScriptKind {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (lower.endsWith('.ts')) return ts.ScriptKind.TS;
  if (lower.endsWith('.jsx')) return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
}

function getLineNumber(sourceFile: ts.SourceFile, pos: number): number {
  return sourceFile.getLineAndCharacterOfPosition(pos).line + 1;
}

// ---------------------------------------------------------------------------
// CodePatternExtractor
// ---------------------------------------------------------------------------

export class CodePatternExtractor {
  private scanner: FileScanner;

  constructor(scanner?: FileScanner) {
    this.scanner = scanner ?? new FileScanner();
  }

  /**
   * Extract all process-related patterns from a project directory.
   */
  async extract(projectRoot: string, framework: FrameworkId): Promise<ExtractionResult> {
    const result: ExtractionResult = {
      framework,
      routes: [],
      event_handlers: [],
      cron_jobs: [],
      middleware: [],
      migrations: [],
      ci_pipelines: [],
      errors: [],
    };

    try {
      const files = await this.scanner.scan(projectRoot);

      for (const filePath of files) {
        try {
          const source = readFileSync(filePath, 'utf-8');
          const relPath = relative(projectRoot, filePath).replace(/\\/g, '/');

          this._extractFromSource(filePath, relPath, source, framework, result);
        } catch (err) {
          result.errors.push(`Failed to read ${filePath}: ${(err as Error).message}`);
        }
      }

      // Non-code extractions
      this._extractMigrations(projectRoot, result);
      this._extractCiPipelines(projectRoot, result);
      this._extractNextJsRoutes(projectRoot, framework, result);
    } catch (err) {
      result.errors.push(`Scan failed: ${(err as Error).message}`);
    }

    return result;
  }

  // -----------------------------------------------------------------------
  // Source-level extraction
  // -----------------------------------------------------------------------

  private _extractFromSource(
    filePath: string,
    relPath: string,
    source: string,
    framework: FrameworkId,
    result: ExtractionResult
  ): void {
    const scriptKind = detectScriptKind(filePath);
    const sourceFile = ts.createSourceFile(
      filePath,
      source,
      ts.ScriptTarget.Latest,
      true,
      scriptKind
    );

    // Use extractCallExpressions for generic call-based patterns
    const calls = extractCallExpressions(filePath, source);

    // Route extraction
    this._extractRoutes(calls, relPath, framework, result);

    // Event handler extraction
    this._extractEventHandlers(calls, relPath, result);

    // Cron job extraction
    this._extractCronJobs(calls, relPath, result);

    // Middleware extraction
    this._extractMiddleware(calls, relPath, source, result);

    // NestJS decorator-based extraction
    if (framework === 'nestjs') {
      this._extractNestDecorators(sourceFile, relPath, result);
    }
  }

  // -----------------------------------------------------------------------
  // Route extraction
  // -----------------------------------------------------------------------

  private _extractRoutes(
    calls: Array<{ object: string; method: string; args: string[]; file: string; line: number }>,
    relPath: string,
    framework: FrameworkId,
    result: ExtractionResult
  ): void {
    for (const call of calls) {
      // Express/Fastify/Koa: app.get('/path', handler), router.post('/path', handler)
      if (HTTP_METHODS.has(call.method.toLowerCase()) && call.args.length >= 1) {
        const pathArg = call.args[0];
        // Only match if first arg looks like a route path (starts with / or is a string)
        if (pathArg.startsWith("'") || pathArg.startsWith('"') || pathArg.startsWith('`')) {
          const routePath = pathArg.replace(/^['"`]|['"`]$/g, '');
          const handlerArgs = call.args.slice(1);
          const middleware = handlerArgs.slice(0, -1);
          const handler = handlerArgs[handlerArgs.length - 1] || 'anonymous';

          result.routes.push({
            method: call.method.toUpperCase(),
            path: routePath,
            handler,
            file: relPath,
            line: call.line,
            middleware,
          });
        }
      }

      // Fastify: fastify.route({ method, url, handler })
      if (call.method === 'route' && call.args.length >= 1) {
        // Can't fully parse object literals from args, but flag it
        result.routes.push({
          method: 'ROUTE',
          path: '<object>',
          handler: call.args[0] || 'anonymous',
          file: relPath,
          line: call.line,
          middleware: [],
        });
      }
    }
  }

  // -----------------------------------------------------------------------
  // Event handler extraction
  // -----------------------------------------------------------------------

  private _extractEventHandlers(
    calls: Array<{ object: string; method: string; args: string[]; file: string; line: number }>,
    relPath: string,
    result: ExtractionResult
  ): void {
    for (const call of calls) {
      if (EVENT_OBJECTS.has(call.method) && call.args.length >= 2) {
        const eventName = call.args[0].replace(/^['"`]|['"`]$/g, '');
        result.event_handlers.push({
          event: eventName,
          handler: call.args[1] || 'anonymous',
          file: relPath,
          line: call.line,
        });
      }
    }
  }

  // -----------------------------------------------------------------------
  // Cron job extraction
  // -----------------------------------------------------------------------

  private _extractCronJobs(
    calls: Array<{ object: string; method: string; args: string[]; file: string; line: number }>,
    relPath: string,
    result: ExtractionResult
  ): void {
    for (const call of calls) {
      if (CRON_CALLERS.has(call.method) && call.args.length >= 2) {
        const schedule = call.args[0].replace(/^['"`]|['"`]$/g, '');
        // Basic cron pattern check
        if (/^[\d*\/,-]+(\s+[\d*\/,-]+){4,5}$/.test(schedule) || schedule.includes('*')) {
          result.cron_jobs.push({
            schedule,
            handler: call.args[1] || 'anonymous',
            file: relPath,
            line: call.line,
          });
        }
      }
    }
  }

  // -----------------------------------------------------------------------
  // Middleware extraction
  // -----------------------------------------------------------------------

  private _extractMiddleware(
    calls: Array<{ object: string; method: string; args: string[]; file: string; line: number }>,
    relPath: string,
    _source: string,
    result: ExtractionResult
  ): void {
    for (const call of calls) {
      // app.use() or router.use()
      if (call.method === 'use' && call.args.length >= 1) {
        const name = call.args[0].replace(/^['"`]|['"`]$/g, '');
        result.middleware.push({
          name,
          file: relPath,
          line: call.line,
          scope: call.args.length > 1 ? 'route' : 'global',
        });
      }
    }
  }

  // -----------------------------------------------------------------------
  // NestJS decorator extraction
  // -----------------------------------------------------------------------

  private _extractNestDecorators(
    sourceFile: ts.SourceFile,
    relPath: string,
    result: ExtractionResult
  ): void {
    let controllerPath = '';

    const visit = (node: ts.Node) => {
      // @Controller('path')
      if (ts.isClassDeclaration(node)) {
        const decorators = ts.getDecorators(node);
        if (decorators) {
          for (const dec of decorators) {
            if (ts.isCallExpression(dec.expression)) {
              const name = dec.expression.expression;
              if (ts.isIdentifier(name) && name.text === 'Controller') {
                const arg = dec.expression.arguments[0];
                if (arg && ts.isStringLiteral(arg)) {
                  controllerPath = arg.text;
                }
              }
            }
          }
        }
      }

      // @Get(), @Post(), etc on methods
      if (ts.isMethodDeclaration(node) && node.name) {
        const decorators = ts.getDecorators(node);
        if (decorators) {
          for (const dec of decorators) {
            if (ts.isCallExpression(dec.expression)) {
              const decName = dec.expression.expression;
              if (ts.isIdentifier(decName) && NEST_DECORATORS.has(decName.text)) {
                let methodPath = '';
                const arg = dec.expression.arguments[0];
                if (arg && ts.isStringLiteral(arg)) {
                  methodPath = arg.text;
                }

                const fullPath = '/' + [controllerPath, methodPath]
                  .filter(Boolean)
                  .join('/')
                  .replace(/\/+/g, '/');

                result.routes.push({
                  method: decName.text.toUpperCase(),
                  path: fullPath,
                  handler: ts.isIdentifier(node.name) ? node.name.text : 'anonymous',
                  file: relPath,
                  line: getLineNumber(sourceFile, node.getStart()),
                  middleware: [],
                });
              }
            }
          }
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
  }

  // -----------------------------------------------------------------------
  // Next.js file-based routing
  // -----------------------------------------------------------------------

  private _extractNextJsRoutes(
    projectRoot: string,
    framework: FrameworkId,
    result: ExtractionResult
  ): void {
    if (framework !== 'nextjs') return;

    // pages/api routing
    const pagesApiDir = join(projectRoot, 'pages', 'api');
    if (existsSync(pagesApiDir)) {
      this._walkNextJsRoutes(pagesApiDir, '/api', result);
    }

    // app router (route.ts files)
    const appDir = join(projectRoot, 'app');
    if (existsSync(appDir)) {
      this._walkAppRouterRoutes(appDir, '', result);
    }

    // src variants
    const srcPagesApiDir = join(projectRoot, 'src', 'pages', 'api');
    if (existsSync(srcPagesApiDir)) {
      this._walkNextJsRoutes(srcPagesApiDir, '/api', result);
    }

    const srcAppDir = join(projectRoot, 'src', 'app');
    if (existsSync(srcAppDir)) {
      this._walkAppRouterRoutes(srcAppDir, '', result);
    }
  }

  private _walkNextJsRoutes(dir: string, basePath: string, result: ExtractionResult): void {
    try {
      const { readdirSync, statSync } = require('node:fs');
      const entries = readdirSync(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          const segment = entry.name.startsWith('[') ? `:${entry.name.slice(1, -1)}` : entry.name;
          this._walkNextJsRoutes(fullPath, `${basePath}/${segment}`, result);
        } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name) && !entry.name.startsWith('_')) {
          const routeName = entry.name.replace(/\.(ts|tsx|js|jsx)$/, '');
          const routePath = routeName === 'index'
            ? basePath || '/'
            : `${basePath}/${routeName}`;

          result.routes.push({
            method: 'ALL',
            path: routePath,
            handler: `export default (pages/api)`,
            file: relative(process.cwd(), fullPath).replace(/\\/g, '/'),
            line: 1,
            middleware: [],
          });
        }
      }
    } catch {
      // Directory walk failed
    }
  }

  private _walkAppRouterRoutes(dir: string, basePath: string, result: ExtractionResult): void {
    try {
      const { readdirSync } = require('node:fs');
      const entries = readdirSync(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          // Skip private folders
          if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
          const segment = entry.name.startsWith('[') ? `:${entry.name.slice(1, -1)}` : entry.name;
          // Route groups: (groupName) → no segment added
          const nextBase = entry.name.startsWith('(')
            ? basePath
            : `${basePath}/${segment}`;
          this._walkAppRouterRoutes(fullPath, nextBase, result);
        } else if (/^route\.(ts|tsx|js|jsx)$/.test(entry.name)) {
          result.routes.push({
            method: 'ALL',
            path: basePath || '/',
            handler: `export (app router)`,
            file: relative(process.cwd(), fullPath).replace(/\\/g, '/'),
            line: 1,
            middleware: [],
          });
        }
      }
    } catch {
      // Directory walk failed
    }
  }

  // -----------------------------------------------------------------------
  // Migration extraction
  // -----------------------------------------------------------------------

  private _extractMigrations(projectRoot: string, result: ExtractionResult): void {
    const migrationDirs = [
      'migrations',
      'db/migrations',
      'database/migrations',
      'prisma/migrations',
      'drizzle',
      'src/migrations',
    ];

    for (const dir of migrationDirs) {
      const fullDir = join(projectRoot, dir);
      if (!existsSync(fullDir)) continue;

      try {
        const { readdirSync } = require('node:fs');
        const entries = readdirSync(fullDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isFile() && /\.(sql|ts|js)$/.test(entry.name)) {
            result.migrations.push({
              file: `${dir}/${entry.name}`,
              name: entry.name.replace(/\.(sql|ts|js)$/, ''),
              operations: [], // Would need deeper parsing
            });
          } else if (entry.isDirectory()) {
            // Prisma-style: each migration in its own folder
            const migrationSql = join(fullDir, entry.name, 'migration.sql');
            if (existsSync(migrationSql)) {
              result.migrations.push({
                file: `${dir}/${entry.name}/migration.sql`,
                name: entry.name,
                operations: [],
              });
            }
          }
        }
      } catch {
        // Skip
      }
    }
  }

  // -----------------------------------------------------------------------
  // CI/CD pipeline extraction
  // -----------------------------------------------------------------------

  private _extractCiPipelines(projectRoot: string, result: ExtractionResult): void {
    const ciFiles = [
      { path: '.github/workflows', type: 'github-actions' },
      { path: '.gitlab-ci.yml', type: 'gitlab-ci' },
      { path: 'Jenkinsfile', type: 'jenkins' },
      { path: '.circleci/config.yml', type: 'circleci' },
      { path: 'azure-pipelines.yml', type: 'azure' },
    ];

    for (const ci of ciFiles) {
      const fullPath = join(projectRoot, ci.path);
      if (!existsSync(fullPath)) continue;

      try {
        const { statSync, readdirSync } = require('node:fs');
        const stat = statSync(fullPath);

        if (stat.isDirectory()) {
          // GitHub Actions: multiple workflow files
          const entries = readdirSync(fullPath);
          for (const entry of entries) {
            if (/\.(yml|yaml)$/.test(entry)) {
              const content = readFileSync(join(fullPath, entry), 'utf-8');
              const parsed = this._parseCiYaml(content, ci.type);
              if (parsed) {
                result.ci_pipelines.push({
                  file: `${ci.path}/${entry}`,
                  ...parsed,
                });
              }
            }
          }
        } else {
          // Single file CI configs
          const content = readFileSync(fullPath, 'utf-8');
          const parsed = this._parseCiYaml(content, ci.type);
          if (parsed) {
            result.ci_pipelines.push({
              file: ci.path,
              ...parsed,
            });
          }
        }
      } catch {
        // Skip malformed CI files
      }
    }
  }

  private _parseCiYaml(
    content: string,
    type: string
  ): { name: string; triggers: string[]; stages: string[] } | null {
    try {
      const doc = yaml.load(content) as Record<string, unknown>;
      if (!doc || typeof doc !== 'object') return null;

      const name = (doc.name as string) || type;
      const triggers: string[] = [];
      const stages: string[] = [];

      // GitHub Actions
      if (type === 'github-actions' && doc.on) {
        if (typeof doc.on === 'string') {
          triggers.push(doc.on);
        } else if (Array.isArray(doc.on)) {
          triggers.push(...doc.on);
        } else if (typeof doc.on === 'object') {
          triggers.push(...Object.keys(doc.on as object));
        }

        if (doc.jobs && typeof doc.jobs === 'object') {
          stages.push(...Object.keys(doc.jobs as object));
        }
      }

      // GitLab CI
      if (type === 'gitlab-ci' && doc.stages) {
        if (Array.isArray(doc.stages)) {
          stages.push(...doc.stages.map(String));
        }
      }

      return { name, triggers, stages };
    } catch {
      return null;
    }
  }
}
