import { globby } from 'globby';
import pLimit from 'p-limit';
import os from 'node:os';

const TS_JS_PATTERNS = [
  '**/*.ts',
  '**/*.tsx',
  '**/*.js',
  '**/*.jsx',
  '**/*.mjs',
  '**/*.cjs',
];

const ALL_PATTERNS = ['**/*'];

const IGNORE_PATTERNS = [
  'node_modules/**',
  '.git/**',
  'dist/**',
  '**/*.map',
  '.specnode/**',
];

export class FileScanner {
  private limit = pLimit(os.cpus().length);

  async scan(dir: string, includeNonCode = false): Promise<string[]> {
    const patterns = includeNonCode ? ALL_PATTERNS : TS_JS_PATTERNS;
    return globby(patterns, {
      cwd: dir,
      gitignore: true,
      absolute: true,
      dot: false,
      ignore: IGNORE_PATTERNS,
    });
  }

  async processAll<T>(
    paths: string[],
    fn: (p: string) => Promise<T>
  ): Promise<T[]> {
    return Promise.all(paths.map(p => this.limit(() => fn(p))));
  }
}
