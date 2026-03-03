import { existsSync, readdirSync, readFileSync, mkdirSync } from 'fs';
import { join, basename, extname } from 'path';
import type { Persona } from './types.js';

export class PersonaManager {
  private readonly directory: string;
  private activeId: string = 'specnode';

  constructor(directory: string) {
    this.directory = directory;
  }

  discover(): Persona[] {
    if (!existsSync(this.directory)) return [];
    const files = readdirSync(this.directory).filter(f => extname(f) === '.md');
    return files.map(f => this._parseFile(join(this.directory, f))).filter((p): p is Persona => p !== null);
  }

  get(id: string): Persona | undefined {
    return this.discover().find(p => p.id === id);
  }

  getActive(): Persona | undefined {
    return this.get(this.activeId);
  }

  getActiveId(): string {
    return this.activeId;
  }

  switchTo(id: string): boolean {
    const persona = this.get(id);
    if (!persona) return false;
    this.activeId = id;
    return true;
  }

  composeSystemPrompt(frozenMemory?: string): string {
    const persona = this.getActive();
    const parts: string[] = [];

    if (persona) {
      parts.push(persona.systemPrompt);
      if (persona.constraints) parts.push(`\nConstraints:\n${persona.constraints}`);
    }

    if (frozenMemory) parts.push(`\n${frozenMemory}`);
    return parts.join('\n');
  }

  getDirectory(): string {
    return this.directory;
  }

  private _parseFile(filePath: string): Persona | null {
    try {
      const raw = readFileSync(filePath, 'utf8');
      const id = basename(filePath, '.md');
      const sections = this._parseSections(raw);

      return {
        id,
        name: sections['Name'] ?? id,
        tone: sections['Tone'] ?? '',
        constraints: sections['Constraints'] ?? '',
        systemPrompt: sections['System Prompt'] ?? '',
        filePath,
      };
    } catch {
      return null;
    }
  }

  private _parseSections(raw: string): Record<string, string> {
    const sections: Record<string, string> = {};
    const lines = raw.split('\n');
    let heading = '';
    let content: string[] = [];

    for (const line of lines) {
      const m = line.match(/^#{1,2}\s+(.+)$/);
      if (m) {
        if (heading) sections[heading] = content.join('\n').trim();
        heading = m[1];
        content = [];
      } else {
        content.push(line);
      }
    }
    if (heading) sections[heading] = content.join('\n').trim();
    return sections;
  }
}
