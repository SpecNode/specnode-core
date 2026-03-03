/**
 * BufferedStream — simple accumulator for capturing stdout/stderr from child processes.
 *
 * Design pattern: NOT a Node.js Transform stream. A lightweight accumulator that
 * CommandRunner writes to instead of piping directly to process.stdout/stderr.
 * Buffers are only flushed to the UI when the task exits with a non-zero code.
 */
export class BufferedStream {
  private readonly label: string;
  private buffer: string[];

  constructor(label: string) {
    this.label = label;
    this.buffer = [];
  }

  /**
   * Append a chunk of output to the internal buffer.
   */
  write(chunk: string | Buffer): void {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    this.buffer.push(text);
  }

  /**
   * Return all buffered content concatenated into a single string.
   */
  getOutput(): string {
    return this.buffer.join('');
  }

  /**
   * Reset the buffer, discarding all captured output.
   */
  clear(): void {
    this.buffer = [];
  }

  /**
   * Returns true if nothing has been written to the buffer yet.
   */
  isEmpty(): boolean {
    return this.buffer.length === 0;
  }

  /**
   * Label identifying which task this stream belongs to.
   */
  getLabel(): string {
    return this.label;
  }
}
