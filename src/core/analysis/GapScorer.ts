import type {
  FeatureRecord,
  GapEntry,
  TodoMetadata,
  FeatureTier,
  PriorityLevel,
} from './types.js';
import type { RepomapEntry } from '../mapper/types.js';

/** Weights for each effort factor */
export const EFFORT_WEIGHTS = {
  fileCount: 0.30,
  tokenComplexity: 0.25,
  connectivityBlastRadius: 0.25,
  dependencyChainLength: 0.20,
} as const;

/** Base value score per tier */
export const VALUE_BASES: Record<FeatureTier, number> = {
  public: 7,
  pro: 5,
  private: 3,
} as const;

/** Priority adjustment per priority level */
export const PRIORITY_ADJUSTMENTS: Record<PriorityLevel, number> = {
  high: 2,
  medium: 0,
  low: -2,
} as const;

/**
 * Scores planned features by estimated effort, projected value, and priority.
 * Uses heuristic factors from todo frontmatter and optional MapperEngine repomap data.
 */
export class GapScorer {
  constructor(private repomapEntries?: RepomapEntry[]) {}

  /**
   * Score all planned features and return GapEntry array.
   */
  scoreGaps(
    plannedFeatures: FeatureRecord[],
    todos: TodoMetadata[],
    dependencies: Map<number, number[]>,
  ): GapEntry[] {
    const todoMap = new Map<number, TodoMetadata>();
    for (const todo of todos) {
      todoMap.set(todo.featureNumber, todo);
    }

    return plannedFeatures.map(feature => {
      const todo = todoMap.get(feature.number) || null;
      const effortScore = this.computeEffortScore(todo, feature);
      const dependencyBoost = this.computeDependencyBoost(feature, dependencies);
      const valueScore = this.computeValueScore(feature, todo, dependencyBoost);
      const priorityScore = Math.round(((valueScore + dependencyBoost) / Math.max(effortScore, 1)) * 100) / 100;
      const feasibilityScore = this.computeFeasibilityScore(todo);

      return {
        feature,
        effortScore,
        valueScore,
        priorityScore,
        feasibilityScore,
        hasTodo: todo !== null,
        todoPath: todo?.filePath || null,
        affectedFiles: todo?.files || [],
        dependencyBoost,
      };
    });
  }

  /**
   * Compute effort score (1-10) based on file count, token complexity,
   * connectivity blast radius, and dependency chain length.
   */
  computeEffortScore(todo: TodoMetadata | null, feature: FeatureRecord): number {
    if (!todo && !this.repomapEntries) return 5;

    const fileCount = this.normalizeFileCount(todo?.files?.length || 0);
    const tokenComplexity = this.computeTokenComplexity(todo);
    const connectivityBlastRadius = this.computeConnectivityBlastRadius(todo);
    const dependencyChainLength = this.normalizeDependencyChain(0); // simplified

    const raw =
      fileCount * EFFORT_WEIGHTS.fileCount +
      tokenComplexity * EFFORT_WEIGHTS.tokenComplexity +
      connectivityBlastRadius * EFFORT_WEIGHTS.connectivityBlastRadius +
      dependencyChainLength * EFFORT_WEIGHTS.dependencyChainLength;

    return Math.max(1, Math.min(10, Math.round(raw)));
  }

  /**
   * Compute value score (1-10) based on tier, priority, and dependency boost.
   */
  computeValueScore(feature: FeatureRecord, todo: TodoMetadata | null, dependencyBoost: number): number {
    let score = VALUE_BASES[feature.tier] || 5;
    if (todo) {
      score += PRIORITY_ADJUSTMENTS[todo.priority] || 0;
    }
    score += dependencyBoost;
    return Math.max(1, Math.min(10, score));
  }

  /**
   * Compute feasibility score (1-10) from MapperEngine repomap data.
   * Returns null if no repomap data or no matching files.
   */
  computeFeasibilityScore(todo: TodoMetadata | null): number | null {
    if (!this.repomapEntries || !todo || !todo.files || todo.files.length === 0) return null;

    const matchedEntries = this.findMatchingEntries(todo.files);
    if (matchedEntries.length === 0) return null;

    const factors: number[] = [];

    for (const entry of matchedEntries) {
      // Type coverage: ratio of typed symbols
      const totalSymbols = entry.symbols.length;
      const typedSymbols = entry.symbols.filter(s =>
        ['function', 'class', 'const'].includes(s.kind),
      ).length;
      const typeCoverage = totalSymbols > 0
        ? Math.round((typedSymbols / totalSymbols) * 10)
        : 5;
      factors.push(Math.max(1, Math.min(10, typeCoverage)));

      // Test existence: check if .test.ts exists in repomap
      const testPath = entry.relativePath.replace(/\.ts$/, '.test.ts');
      const hasTest = this.repomapEntries!.some(e =>
        e.relativePath.replace(/\\/g, '/') === testPath.replace(/\\/g, '/'),
      );
      factors.push(hasTest ? 8 : 3);

      // File size: smaller is more feasible
      const tokens = entry.tokens;
      let sizeScore: number;
      if (tokens < 200) sizeScore = 9;
      else if (tokens < 500) sizeScore = 7;
      else if (tokens < 1000) sizeScore = 5;
      else if (tokens < 2000) sizeScore = 3;
      else sizeScore = 2;
      factors.push(sizeScore);

      // Connectivity: lower is more feasible
      const conn = entry.connectivityScore;
      let connScore: number;
      if (conn < 5) connScore = 9;
      else if (conn < 10) connScore = 7;
      else if (conn < 20) connScore = 5;
      else connScore = 3;
      factors.push(connScore);
    }

    const avg = factors.reduce((a, b) => a + b, 0) / factors.length;
    return Math.max(1, Math.min(10, Math.round(avg)));
  }

  /**
   * Return top N gaps sorted by priority score (descending).
   * Ties broken by lower feature number.
   */
  generateRecommendations(gaps: GapEntry[], count: number = 5): GapEntry[] {
    const sorted = [...gaps].sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return a.feature.number - b.feature.number;
    });
    return sorted.slice(0, count);
  }

  // ---- Private helpers ----

  private computeDependencyBoost(feature: FeatureRecord, dependencies: Map<number, number[]>): number {
    if (feature.phaseNumber === null) return 0;
    for (const [, deps] of dependencies) {
      if (deps.includes(feature.phaseNumber)) return 1;
    }
    return 0;
  }

  private normalizeFileCount(count: number): number {
    if (count === 0) return 1;
    if (count <= 3) return 3;
    if (count <= 6) return 5;
    if (count <= 10) return 7;
    return 9;
  }

  private computeTokenComplexity(todo: TodoMetadata | null): number {
    if (!todo || !this.repomapEntries) return 5;
    const matched = this.findMatchingEntries(todo.files);
    if (matched.length === 0) return 5;
    const totalTokens = matched.reduce((sum, e) => sum + e.tokens, 0);
    if (totalTokens < 500) return 2;
    if (totalTokens < 2000) return 4;
    if (totalTokens < 5000) return 6;
    if (totalTokens < 10000) return 8;
    return 10;
  }

  private computeConnectivityBlastRadius(todo: TodoMetadata | null): number {
    if (!todo || !this.repomapEntries) return 5;
    const matched = this.findMatchingEntries(todo.files);
    if (matched.length === 0) return 5;
    const avgConnectivity = matched.reduce((sum, e) => sum + e.connectivityScore, 0) / matched.length;
    if (avgConnectivity < 5) return 2;
    if (avgConnectivity < 10) return 4;
    if (avgConnectivity < 20) return 6;
    if (avgConnectivity < 40) return 8;
    return 10;
  }

  private normalizeDependencyChain(depth: number): number {
    if (depth === 0) return 1;
    if (depth === 1) return 3;
    if (depth === 2) return 5;
    return 7;
  }

  private findMatchingEntries(files: string[]): RepomapEntry[] {
    if (!this.repomapEntries) return [];
    return files
      .map(todoFile => {
        const normalizedTodo = todoFile.replace(/\\/g, '/');
        return this.repomapEntries!.find(
          entry => entry.relativePath.replace(/\\/g, '/') === normalizedTodo,
        );
      })
      .filter((entry): entry is RepomapEntry => entry !== undefined);
  }
}
