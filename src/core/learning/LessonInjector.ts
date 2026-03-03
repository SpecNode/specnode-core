/**
 * LessonInjector — Lesson Retrieval & Context Formatting
 *
 * Queries relevant lessons from the phase_lessons table by tag overlap
 * and formats them as XML for injection into PlanEngine's planning prompt.
 *
 * Mirrors MemoryManager.getRelevantContext() pattern:
 *   1. Extract keywords from phase description.
 *   2. Query StateManager.searchLessonsByTags() for matching lessons.
 *   3. Score matches by: severity weight (critical=3, important=2, minor=1) + tag overlap count + recency.
 *   4. Return top-N within token budget, formatted as <prior_lessons> XML.
 */

import type { StateManager, PhaseLesson } from '../StateManager.js';

export interface InjectedLessonsResult {
  xml: string;
  lessonCount: number;
  lessonsUsed: PhaseLesson[];
}

export class LessonInjector {
  private readonly stateManager: StateManager;

  constructor(stateManager: StateManager) {
    this.stateManager = stateManager;
  }

  /**
   * Retrieve relevant lessons for a phase and format as XML for PlanEngine injection.
   *
   * @param phaseDescription - The phase description text (used to extract search keywords).
   * @param tags - Additional search tags (e.g., from phase requirements, feature slug).
   * @param maxTokens - Maximum token budget for the injected XML block (default: 1000).
   * @returns InjectedLessonsResult with XML string and metadata.
   */
  getRelevantLessons(
    phaseDescription: string,
    tags: string[] = [],
    maxTokens: number = 1000
  ): InjectedLessonsResult {
    // Step 1: Extract keywords from phase description
    const keywords = this._extractKeywords(phaseDescription);
    const searchTags = [...new Set([...tags, ...keywords])];

    // Step 2: Query lessons by tag overlap
    const allLessons = searchTags.length > 0
      ? this.stateManager.searchLessonsByTags(searchTags)
      : this.stateManager.getLessons();

    if (allLessons.length === 0) {
      return { xml: '', lessonCount: 0, lessonsUsed: [] };
    }

    // Step 3: Score and rank
    const scored = allLessons.map(lesson => ({
      lesson,
      score: this._scoreLessonRelevance(lesson, searchTags),
    }));
    scored.sort((a, b) => b.score - a.score);

    // Step 4: Select top-N within token budget
    const selected: PhaseLesson[] = [];
    let estimatedTokens = 0; // token counter for budget tracking
    const tokensPerLesson = 200; // ~200 tokens per formatted lesson

    for (const { lesson } of scored) {
      if (estimatedTokens + tokensPerLesson > maxTokens) break;
      if (selected.length >= 5) break; // max 5 lessons
      // Deduplicate by title_hash
      if (selected.some(s => s.title_hash === lesson.title_hash)) continue;
      selected.push(lesson);
      estimatedTokens += tokensPerLesson;
    }

    if (selected.length === 0) {
      return { xml: '', lessonCount: 0, lessonsUsed: [] };
    }

    // Step 5: Format as XML
    const xml = this._formatXml(selected);
    return { xml, lessonCount: selected.length, lessonsUsed: selected };
  }

  /**
   * Extract searchable keywords from a phase description.
   * Splits on whitespace, filters common stop words, lowercases, returns unique terms.
   */
  _extractKeywords(text: string): string[] {
    const stopWords = new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
      'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
      'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
      'could', 'should', 'may', 'might', 'must', 'shall', 'can', 'that',
      'this', 'these', 'those', 'it', 'its', 'not', 'no', 'nor', 'so',
      'if', 'then', 'than', 'too', 'very', 'just', 'also', 'as', 'into',
    ]);
    return [...new Set(
      text.toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter(word => word.length > 2 && !stopWords.has(word))
    )];
  }

  /**
   * Score a lesson's relevance to the search tags.
   * Composite score: severity weight + tag overlap + recency bonus.
   */
  _scoreLessonRelevance(lesson: PhaseLesson, searchTags: string[]): number {
    // Severity weight
    const severityWeights: Record<string, number> = { critical: 3, important: 2, minor: 1 };
    const severityScore = severityWeights[lesson.severity] || 1;

    // Tag overlap count
    const lessonTags = new Set(lesson.tags.map(t => t.toLowerCase()));
    const overlapCount = searchTags.filter(t => lessonTags.has(t.toLowerCase())).length;

    // Recency bonus (more recent phases get a small boost)
    const recencyBonus = Math.min(lesson.phase_number / 100, 0.5);

    return severityScore + (overlapCount * 2) + recencyBonus;
  }

  /**
   * Format selected lessons as XML block for PlanEngine injection.
   */
  _formatXml(lessons: PhaseLesson[]): string {
    const entries = lessons.map(l =>
      `  <lesson phase="${l.phase_number}" category="${l.category}" severity="${l.severity}">\n    <title>${this._escapeXml(l.title)}</title>\n    <lesson>${this._escapeXml(l.lesson)}</lesson>\n  </lesson>`
    ).join('\n');
    return `<prior_lessons>\n${entries}\n</prior_lessons>`;
  }

  _escapeXml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
