import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LessonInjector } from './LessonInjector.js';
import type { StateManager, PhaseLesson } from '../StateManager.js';

function mockStateManager(overrides: Partial<Record<string, any>> = {}): StateManager {
  return {
    getLessons: vi.fn(() => []),
    searchLessonsByTags: vi.fn(() => []),
    ...overrides,
  } as unknown as StateManager;
}

function makeLesson(overrides: Partial<PhaseLesson> = {}): PhaseLesson {
  return {
    id: 1,
    phase_number: 14,
    phase_slug: 'todo-assessment',
    title: 'Constructor injection required for testability',
    title_hash: 'abc123',
    category: 'technical',
    severity: 'critical',
    context: 'NodeExecutor needed mock dependencies.',
    lesson: 'Always use constructor injection.',
    tags: ['constructor-injection', 'testability'],
    created_at: Date.now(),
    ...overrides,
  };
}

describe('LessonInjector', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('getRelevantLessons() returns empty result when no lessons exist', () => {
    const sm = mockStateManager({ searchLessonsByTags: vi.fn(() => []) });
    const injector = new LessonInjector(sm);

    const result = injector.getRelevantLessons('Build a todo system', ['todo']);
    expect(result.xml).toBe('');
    expect(result.lessonCount).toBe(0);
    expect(result.lessonsUsed).toEqual([]);
  });

  it('getRelevantLessons() formats lessons as XML with prior_lessons wrapper', () => {
    const lessons = [
      makeLesson({ id: 1, title_hash: 'h1' }),
      makeLesson({ id: 2, title: 'BOM section check', title_hash: 'h2', category: 'process', severity: 'important' }),
    ];
    const sm = mockStateManager({ searchLessonsByTags: vi.fn(() => lessons) });
    const injector = new LessonInjector(sm);

    const result = injector.getRelevantLessons('todo assessment', ['todo']);
    expect(result.xml).toContain('<prior_lessons>');
    expect(result.xml).toContain('<lesson phase=');
    expect(result.xml).toContain('<title>');
    expect(result.xml).toContain('</prior_lessons>');
    expect(result.lessonCount).toBe(2);
  });

  it('getRelevantLessons() prioritizes critical over minor lessons', () => {
    const lessons = [
      makeLesson({ id: 1, title_hash: 'h1', severity: 'critical', title: 'Critical A' }),
      makeLesson({ id: 2, title_hash: 'h2', severity: 'critical', title: 'Critical B' }),
      makeLesson({ id: 3, title_hash: 'h3', severity: 'important', title: 'Important A' }),
      makeLesson({ id: 4, title_hash: 'h4', severity: 'important', title: 'Important B' }),
      makeLesson({ id: 5, title_hash: 'h5', severity: 'minor', title: 'Minor A' }),
      makeLesson({ id: 6, title_hash: 'h6', severity: 'minor', title: 'Minor B' }),
    ];
    const sm = mockStateManager({ searchLessonsByTags: vi.fn(() => lessons) });
    const injector = new LessonInjector(sm);

    const result = injector.getRelevantLessons('test', ['test']);
    const titles = result.lessonsUsed.map(l => l.title);
    expect(titles).toContain('Critical A');
    expect(titles).toContain('Critical B');
    expect(titles).toContain('Important A');
    expect(titles).toContain('Important B');
    expect(result.lessonCount).toBe(5);
  });

  it('getRelevantLessons() respects maxTokens budget', () => {
    const lessons = [
      makeLesson({ id: 1, title_hash: 'h1' }),
      makeLesson({ id: 2, title_hash: 'h2', title: 'Second lesson' }),
      makeLesson({ id: 3, title_hash: 'h3', title: 'Third lesson' }),
    ];
    const sm = mockStateManager({ searchLessonsByTags: vi.fn(() => lessons) });
    const injector = new LessonInjector(sm);

    const result = injector.getRelevantLessons('test', ['test'], 250);
    expect(result.lessonCount).toBe(1);
  });

  it('getRelevantLessons() deduplicates by title_hash', () => {
    const lessons = [
      makeLesson({ id: 1, title_hash: 'same-hash' }),
      makeLesson({ id: 2, title_hash: 'same-hash', title: 'Duplicate' }),
    ];
    const sm = mockStateManager({ searchLessonsByTags: vi.fn(() => lessons) });
    const injector = new LessonInjector(sm);

    const result = injector.getRelevantLessons('test', ['test']);
    expect(result.lessonCount).toBe(1);
  });

  it('getRelevantLessons() caps at 5 lessons maximum', () => {
    const lessons = Array.from({ length: 10 }, (_, i) =>
      makeLesson({ id: i + 1, title_hash: `h${i}`, title: `Lesson ${i}` })
    );
    const sm = mockStateManager({ searchLessonsByTags: vi.fn(() => lessons) });
    const injector = new LessonInjector(sm);

    const result = injector.getRelevantLessons('test', ['test']);
    expect(result.lessonCount).toBeLessThanOrEqual(5);
  });

  it('_extractKeywords() filters stop words and short words', () => {
    const sm = mockStateManager();
    const injector = new LessonInjector(sm);

    const keywords = injector._extractKeywords('the quick brown fox');
    expect(keywords).toContain('quick');
    expect(keywords).toContain('brown');
    expect(keywords).toContain('fox');
    expect(keywords).not.toContain('the');
  });

  it('_extractKeywords() lowercases and deduplicates', () => {
    const sm = mockStateManager();
    const injector = new LessonInjector(sm);

    const keywords = injector._extractKeywords('SQLite sqlite SQLITE');
    expect(keywords).toEqual(['sqlite']);
  });

  it('_scoreLessonRelevance() scores critical higher than minor', () => {
    const sm = mockStateManager();
    const injector = new LessonInjector(sm);

    const critical = makeLesson({ severity: 'critical' });
    const minor = makeLesson({ severity: 'minor' });
    const tags = ['constructor-injection'];

    expect(injector._scoreLessonRelevance(critical, tags))
      .toBeGreaterThan(injector._scoreLessonRelevance(minor, tags));
  });

  it('_scoreLessonRelevance() boosts score for tag overlap', () => {
    const sm = mockStateManager();
    const injector = new LessonInjector(sm);

    const lesson = makeLesson({ tags: ['sqlite', 'migration'] });
    const oneTag = injector._scoreLessonRelevance(lesson, ['sqlite']);
    const twoTags = injector._scoreLessonRelevance(lesson, ['sqlite', 'migration']);

    expect(twoTags).toBeGreaterThan(oneTag);
  });

  it('_formatXml() escapes special characters', () => {
    const sm = mockStateManager();
    const injector = new LessonInjector(sm);

    const lesson = makeLesson({ title: 'Use <T> & "generics"', lesson: 'Escape <html> & "quotes"' });
    const xml = injector._formatXml([lesson]);
    expect(xml).toContain('&lt;T&gt;');
    expect(xml).toContain('&amp;');
    expect(xml).toContain('&quot;generics&quot;');
  });

  it('_formatXml() includes phase number and category attributes', () => {
    const sm = mockStateManager();
    const injector = new LessonInjector(sm);

    const lesson = makeLesson({ phase_number: 14, category: 'technical' });
    const xml = injector._formatXml([lesson]);
    expect(xml).toContain('phase="14"');
    expect(xml).toContain('category="technical"');
  });
});
