import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

export class ContentHasher {
  /**
   * Streaming SHA-256 hash of a file. Memory-efficient for large files.
   */
  async hash(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const h = createHash('sha256');
      const stream = createReadStream(filePath);
      stream.on('data', (chunk) => h.update(chunk));
      stream.on('end', () => resolve(h.digest('hex')));
      stream.on('error', reject);
    });
  }

  /**
   * Synchronous hash of an in-memory string. For cases where content is already loaded.
   */
  hashSync(content: string): string {
    return createHash('sha256').update(content).digest('hex');
  }
}
