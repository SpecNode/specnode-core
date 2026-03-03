import { describe, it, expect } from 'vitest';
import { BufferedStream } from './BufferedStream.js';

describe('BufferedStream', () => {
  it('stores the constructor label', () => {
    const stream = new BufferedStream('test-task');
    expect(stream.getLabel()).toBe('test-task');
  });

  it('starts with an empty buffer', () => {
    const stream = new BufferedStream('x');
    expect(stream.isEmpty()).toBe(true);
    expect(stream.getOutput()).toBe('');
  });

  it('writes a string chunk', () => {
    const stream = new BufferedStream('x');
    stream.write('hello');
    expect(stream.getOutput()).toBe('hello');
  });

  it('writes a Buffer chunk', () => {
    const stream = new BufferedStream('x');
    stream.write(Buffer.from('binary data', 'utf8'));
    expect(stream.getOutput()).toBe('binary data');
  });

  it('preserves multi-write ordering', () => {
    const stream = new BufferedStream('x');
    stream.write('first ');
    stream.write('second ');
    stream.write('third');
    expect(stream.getOutput()).toBe('first second third');
  });

  it('getOutput returns empty string for empty buffer', () => {
    const stream = new BufferedStream('x');
    expect(stream.getOutput()).toBe('');
  });

  it('clear resets the buffer', () => {
    const stream = new BufferedStream('x');
    stream.write('some data');
    stream.clear();
    expect(stream.getOutput()).toBe('');
    expect(stream.isEmpty()).toBe(true);
  });

  it('isEmpty returns false after write', () => {
    const stream = new BufferedStream('x');
    stream.write('data');
    expect(stream.isEmpty()).toBe(false);
  });
});
