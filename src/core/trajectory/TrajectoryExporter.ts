import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import type { TrajectoryTurn, ExportFormat } from './types.js';
import { SecretRedactor } from '../logging/SecretRedactor.js';

export class TrajectoryExporter {
  private readonly redactor: SecretRedactor;

  constructor(redactor?: SecretRedactor) {
    this.redactor = redactor ?? new SecretRedactor();
  }

  export(turns: TrajectoryTurn[], format: ExportFormat, outputDir: string, sessionId: string): string {
    if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `trajectory-${sessionId.slice(0, 8)}-${ts}.${format === 'jsonl' ? 'jsonl' : 'json'}`;
    const filePath = join(outputDir, filename);
    const redacted = turns.map(t => ({ ...t, content: this.redactor.redact(t.content) }));

    switch (format) {
      case 'sharegpt': writeFileSync(filePath, JSON.stringify(this._toShareGPT(redacted), null, 2)); break;
      case 'jsonl': writeFileSync(filePath, redacted.map(t => JSON.stringify(t)).join('\n') + '\n'); break;
      case 'openai': writeFileSync(filePath, JSON.stringify(this._toOpenAI(redacted), null, 2)); break;
    }
    return filePath;
  }

  private _toShareGPT(turns: TrajectoryTurn[]) {
    return { conversations: [{ id: 'export', conversations: turns.map(t => ({ from: t.role === 'assistant' ? 'gpt' : t.role, value: t.content })) }] };
  }

  private _toOpenAI(turns: TrajectoryTurn[]) {
    return { messages: turns.map(t => ({ role: t.role, content: t.content })) };
  }
}
