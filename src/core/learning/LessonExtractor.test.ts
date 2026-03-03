import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LessonExtractor, type ExtractedLesson } from './LessonExtractor.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { StateManager } from '../StateManager.js';

// Mock fs
vi.mock('fs', () => ({
  existsSync: vi.fn(() => false),
  readFileSync: vi.fn(() => ''),
  writeFileSync: vi.fn(),
  readdirSync: vi.fn(() => []),
}));

// Mock child_process
vi.mock('child_process', () => ({
  execSync: vi.fn(() => 'abc1234 some commit message'),
}));

import { existsSync, readFileSync, writeFileSync, readdirSync } from 'fs';
import { execSync } from 'child_process';

const sampleLessons: ExtractedLesson[] = [
  {
    title: 'Constructor injection required for testability',
    category: 'technical',
    severity: 'critical',
    context: 'NodeExecutor needed mock dependencies for unit tests.',
    lesson: 'Always use constructor injection for classes that interact with external services.',
    tags: ['constructor-injection', 'testability', 'dependency-injection'],
  },
  {
    title: 'BOM section missing from initial PLAN.md',
    category: 'process',
    severity: 'important',
    context: 'Plan checker flagged missing infrastructure_bom in first iteration.',
    lesson: 'Verify BOM section exists before submitting plan for review.',
    tags: ['bom', 'plan-checker', 'infrastructure'],
  },
];

function mockStateManager(): StateManager {
  return {
    insertLesson: vi.fn(),
    insertCalibration: vi.fn(),
    getLessons: vi.fn(() => []),
  } as unknown as StateManager;
}

function mockLLMRouter(): LLMRouter {
  return {
    execute: vi.fn(async () => ({
      text: JSON.stringify(sampleLessons),
      model: 'gpt-4o-mini',
      provider: 'openai',
      latencyMs: 100,
    })),
  } as unknown as LLMRouter;
}

describe('LessonExtractor', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('generateLessons() synthesizes lessons from SUMMARY.md via LLM', async () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue(['14-SUMMARY.md'] as any);
    vi.mocked(readFileSync).mockReturnValue('# Phase 14 Summary\nCompleted todo assessment engine.');
    vi.mocked(writeFileSync).mockImplementation(() => {});

    const result = await extractor.generateLessons(14, '/fake/phase/dir', 'todo-assessment');

    expect(llm.execute).toHaveBeenCalledWith(2, expect.any(String), expect.objectContaining({
      maxOutputTokens: 1024,
    }));
    expect(writeFileSync).toHaveBeenCalled();
    expect(sm.insertLesson).toHaveBeenCalledTimes(2);
    expect(result.lessons).toHaveLength(2);
    expect(result.phaseNumber).toBe(14);
  });

  it('generateLessons() throws when no SUMMARY.md exists', async () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    vi.mocked(existsSync).mockReturnValue(false);
    vi.mocked(readdirSync).mockReturnValue([] as any);

    await expect(extractor.generateLessons(14, '/fake/dir', 'test'))
      .rejects.toThrow('No SUMMARY.md found');
  });

  it('generateLessons() handles missing optional artifacts gracefully', async () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    vi.mocked(existsSync).mockImplementation((p: any) => {
      const path = String(p);
      if (path.includes('SUMMARY')) return true;
      return path.includes('/fake/phase/dir'); // directory exists
    });
    vi.mocked(readdirSync).mockReturnValue(['14-SUMMARY.md'] as any);
    vi.mocked(readFileSync).mockReturnValue('# Summary content');
    vi.mocked(writeFileSync).mockImplementation(() => {});

    const result = await extractor.generateLessons(14, '/fake/phase/dir', 'test');
    expect(llm.execute).toHaveBeenCalled();
    expect(result.lessons).toHaveLength(2);
  });

  it('_parseLessonResponse() strips markdown fences', () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    const input = '```json\n' + JSON.stringify(sampleLessons) + '\n```';
    const parsed = extractor._parseLessonResponse(input);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].title).toBe('Constructor injection required for testability');
  });

  it('_parseLessonResponse() returns empty array on invalid JSON', () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    const parsed = extractor._parseLessonResponse('not json at all');
    expect(parsed).toEqual([]);
  });

  it('_parseLessonResponse() filters lessons with invalid category', () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    const lessons = [
      { ...sampleLessons[0] },
      { ...sampleLessons[1], category: 'invalid' },
    ];
    const parsed = extractor._parseLessonResponse(JSON.stringify(lessons));
    expect(parsed).toHaveLength(1);
    expect(parsed[0].category).toBe('technical');
  });

  it('_parseLessonResponse() filters lessons with missing required fields', () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    const lessons = [
      { ...sampleLessons[0] },
      { category: 'process', severity: 'minor', context: 'ctx', lesson: 'l', tags: [] },
    ];
    const parsed = extractor._parseLessonResponse(JSON.stringify(lessons));
    expect(parsed).toHaveLength(1);
  });

  it('_formatLessonsMarkdown() produces categorized Markdown', () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    const md = extractor._formatLessonsMarkdown(sampleLessons, 14, 'todo-assessment');
    expect(md).toContain('# Lessons');
    expect(md).toContain('### Technical');
    expect(md).toContain('### Process');
    expect(md).toContain('Constructor injection required for testability');
    expect(md).toContain('`bom`');
  });

  it('recordCalibration() stores all 4 dimensions', async () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    await extractor.recordCalibration(14, 'todo-assessment',
      { plans: 4, files: 10, budget: 1.0, duration: 3 },
      { plans: 4, files: 12, budget: 0.8, duration: 4 }
    );

    expect(sm.insertCalibration).toHaveBeenCalledTimes(4);
    const calls = vi.mocked(sm.insertCalibration).mock.calls;
    expect(calls[0][0]).toMatchObject({ dimension: 'plans', accuracy: 1 });
    expect(calls[1][0]).toMatchObject({ dimension: 'files', accuracy: 1.2 });
  });

  it('recordCalibration() handles zero predicted gracefully', async () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    await extractor.recordCalibration(14, 'test',
      { plans: 0, files: 5, budget: 0, duration: 2 },
      { plans: 3, files: 5, budget: 0.5, duration: 2 }
    );

    const calls = vi.mocked(sm.insertCalibration).mock.calls;
    expect(calls[0][0]).toMatchObject({ dimension: 'plans', accuracy: 0 });
    expect(calls[2][0]).toMatchObject({ dimension: 'budget', accuracy: 0 });
  });

  it('generateLessons() handles LLM failure gracefully', async () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    vi.mocked(llm.execute).mockRejectedValue(new Error('rate limited'));
    const extractor = new LessonExtractor(sm, llm);

    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue(['14-SUMMARY.md'] as any);
    vi.mocked(readFileSync).mockReturnValue('# Summary');

    await expect(extractor.generateLessons(14, '/fake/dir', 'test'))
      .rejects.toThrow('rate limited');
  });

  it('generateLessons() handles git log failure gracefully', async () => {
    const sm = mockStateManager();
    const llm = mockLLMRouter();
    const extractor = new LessonExtractor(sm, llm);

    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue(['14-SUMMARY.md'] as any);
    vi.mocked(readFileSync).mockReturnValue('# Summary');
    vi.mocked(writeFileSync).mockImplementation(() => {});
    vi.mocked(execSync).mockImplementation(() => { throw new Error('not a git repo'); });

    const result = await extractor.generateLessons(14, '/fake/dir', 'test');
    expect(result.lessons).toHaveLength(2);
  });
});
