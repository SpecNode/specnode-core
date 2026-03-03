import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { PersonaManager } from './PersonaManager.js';

const PERSONA_MD = `# Name

Test Bot

## Tone

Friendly and concise

## Constraints

Never use emojis

## System Prompt

You are a helpful test bot.
`;

describe('PersonaManager', () => {
  let dir: string;
  let mgr: PersonaManager;

  beforeEach(() => {
    dir = join(tmpdir(), `specnode-persona-${randomUUID()}`);
    mkdirSync(dir, { recursive: true });
    mgr = new PersonaManager(dir);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('discover returns empty for missing directory', () => {
    const m = new PersonaManager(join(dir, 'nonexistent'));
    expect(m.discover()).toHaveLength(0);
  });

  it('discover parses persona files', () => {
    writeFileSync(join(dir, 'testbot.md'), PERSONA_MD);
    const personas = mgr.discover();
    expect(personas).toHaveLength(1);
    expect(personas[0].id).toBe('testbot');
    expect(personas[0].name).toBe('Test Bot');
    expect(personas[0].tone).toBe('Friendly and concise');
    expect(personas[0].constraints).toBe('Never use emojis');
    expect(personas[0].systemPrompt).toBe('You are a helpful test bot.');
  });

  it('get returns persona by id', () => {
    writeFileSync(join(dir, 'alpha.md'), '# Name\n\nAlpha\n\n## System Prompt\n\nBe alpha.');
    expect(mgr.get('alpha')?.name).toBe('Alpha');
    expect(mgr.get('nonexistent')).toBeUndefined();
  });

  it('switchTo changes active persona', () => {
    writeFileSync(join(dir, 'a.md'), '# Name\n\nA\n\n## System Prompt\n\nA prompt');
    writeFileSync(join(dir, 'b.md'), '# Name\n\nB\n\n## System Prompt\n\nB prompt');
    expect(mgr.switchTo('a')).toBe(true);
    expect(mgr.getActiveId()).toBe('a');
    expect(mgr.switchTo('nonexistent')).toBe(false);
  });

  it('composeSystemPrompt combines persona and frozen memory', () => {
    writeFileSync(join(dir, 'bot.md'), '# Name\n\nBot\n\n## Constraints\n\nBe safe\n\n## System Prompt\n\nYou are Bot.');
    mgr.switchTo('bot');
    const prompt = mgr.composeSystemPrompt('Frozen memory here');
    expect(prompt).toContain('You are Bot.');
    expect(prompt).toContain('Be safe');
    expect(prompt).toContain('Frozen memory here');
  });

  it('composeSystemPrompt works without frozen memory', () => {
    writeFileSync(join(dir, 'simple.md'), '# Name\n\nSimple\n\n## System Prompt\n\nHello.');
    mgr.switchTo('simple');
    const prompt = mgr.composeSystemPrompt();
    expect(prompt).toContain('Hello.');
    expect(prompt).not.toContain('undefined');
  });

  it('ignores non-md files', () => {
    writeFileSync(join(dir, 'notes.txt'), 'not a persona');
    writeFileSync(join(dir, 'valid.md'), '# Name\n\nValid');
    expect(mgr.discover()).toHaveLength(1);
  });
});
