import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { randomUUID } from 'crypto';
import { PromptInjectionScanner, type ScanResult } from './PromptInjectionScanner.js';

export interface DualStoreOptions {
  baseDir: string;
  memoryFile?: string;
  userFile?: string;
  maxChars?: number;
}

export interface StoreSection {
  heading: string;
  content: string;
}

export class DualStore {
  private readonly baseDir: string;
  private readonly memoryPath: string;
  private readonly userPath: string;
  private readonly maxChars: number;
  private readonly scanner: PromptInjectionScanner;

  constructor(opts: DualStoreOptions) {
    this.baseDir = opts.baseDir;
    this.memoryPath = join(opts.baseDir, opts.memoryFile ?? 'MEMORY.md');
    this.userPath = join(opts.baseDir, opts.userFile ?? 'USER.md');
    this.maxChars = opts.maxChars ?? 50_000;
    this.scanner = new PromptInjectionScanner();

    if (!existsSync(this.baseDir)) {
      mkdirSync(this.baseDir, { recursive: true });
    }
  }

  readMemory(): string {
    return this._readFile(this.memoryPath);
  }

  readUser(): string {
    return this._readFile(this.userPath);
  }

  writeMemory(content: string): ScanResult {
    return this._writeStore(this.memoryPath, content);
  }

  writeUser(content: string): ScanResult {
    return this._writeStore(this.userPath, content);
  }

  getSections(store: 'memory' | 'user'): StoreSection[] {
    const raw = store === 'memory' ? this.readMemory() : this.readUser();
    return this._parseSections(raw);
  }

  updateSection(store: 'memory' | 'user', heading: string, content: string): ScanResult {
    const scanResult = this.scanner.scan(content);
    if (!scanResult.safe) return scanResult;

    const sections = this.getSections(store);
    const idx = sections.findIndex(s => s.heading === heading);
    if (idx >= 0) {
      sections[idx].content = content;
    } else {
      sections.push({ heading, content });
    }

    const rebuilt = sections.map(s => `# ${s.heading}\n\n${s.content}`).join('\n\n');
    this._atomicWrite(store === 'memory' ? this.memoryPath : this.userPath, rebuilt);
    return scanResult;
  }

  removeSection(store: 'memory' | 'user', heading: string): boolean {
    const sections = this.getSections(store);
    const filtered = sections.filter(s => s.heading !== heading);
    if (filtered.length === sections.length) return false;

    const rebuilt = filtered.map(s => `# ${s.heading}\n\n${s.content}`).join('\n\n');
    this._atomicWrite(store === 'memory' ? this.memoryPath : this.userPath, rebuilt);
    return true;
  }

  getMemoryPath(): string {
    return this.memoryPath;
  }

  getUserPath(): string {
    return this.userPath;
  }

  private _writeStore(filePath: string, content: string): ScanResult {
    const scanResult = this.scanner.scan(content);
    if (!scanResult.safe) return scanResult;

    const truncated = content.length > this.maxChars
      ? content.slice(0, this.maxChars)
      : content;

    this._atomicWrite(filePath, truncated);
    return scanResult;
  }

  private _atomicWrite(filePath: string, content: string): void {
    const dir = dirname(filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const tmpPath = join(dir, `.tmp-${randomUUID()}`);
    writeFileSync(tmpPath, content, 'utf8');
    renameSync(tmpPath, filePath);
  }

  private _readFile(filePath: string): string {
    if (!existsSync(filePath)) return '';
    return readFileSync(filePath, 'utf8');
  }

  private _parseSections(raw: string): StoreSection[] {
    if (!raw.trim()) return [];

    const sections: StoreSection[] = [];
    const lines = raw.split('\n');
    let currentHeading = '';
    let currentContent: string[] = [];

    for (const line of lines) {
      const headingMatch = line.match(/^#\s+(.+)$/);
      if (headingMatch) {
        if (currentHeading) {
          sections.push({ heading: currentHeading, content: currentContent.join('\n').trim() });
        }
        currentHeading = headingMatch[1];
        currentContent = [];
      } else {
        currentContent.push(line);
      }
    }

    if (currentHeading) {
      sections.push({ heading: currentHeading, content: currentContent.join('\n').trim() });
    }

    return sections;
  }
}
