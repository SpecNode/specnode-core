/** Tier classification for features */
export type FeatureTier = 'public' | 'pro' | 'private';

/** Feature shipping status */
export type FeatureStatus = 'shipped' | 'planned' | 'unknown';

/** Priority level from todo frontmatter */
export type PriorityLevel = 'high' | 'medium' | 'low';

/** A single feature record parsed from FEATURE-GUIDELINES.md */
export interface FeatureRecord {
  number: number;
  name: string;
  slug: string;
  tier: FeatureTier;
  status: FeatureStatus;
  shippedVersion: string | null;   // e.g., 'v1.0', 'v2.0', null for planned
  requirement: string | null;      // e.g., 'CORE-01', null if none
  rationale: string | null;        // from planned section only
  category: string;                // subsection header (e.g., 'Phase 1: Foundation', 'v3.0 — Fractal Pipeline')
  phaseNumber: number | null;      // phase assignment from ROADMAP.md, null if unassigned
}

/** Enriched gap entry with scores */
export interface GapEntry {
  feature: FeatureRecord;
  effortScore: number;       // 1-10 scale
  valueScore: number;        // 1-10 scale
  priorityScore: number;     // value / effort ratio
  feasibilityScore: number | null;  // 1-10 from MapperEngine data, null if unavailable
  hasTodo: boolean;
  todoPath: string | null;
  affectedFiles: string[];   // from todo frontmatter
  dependencyBoost: number;   // +1 if unblocks other features
}

/** Coverage summary statistics */
export interface CoverageSummary {
  totalFeatures: number;
  shippedFeatures: number;
  plannedFeatures: number;
  unknownFeatures: number;
  coveragePercent: number;
  byTier: {
    public: { shipped: number; planned: number; total: number };
    pro: { shipped: number; planned: number; total: number };
    private: { shipped: number; planned: number; total: number };
  };
}

/** Todo frontmatter extracted from pending todo files */
export interface TodoMetadata {
  featureNumber: number;
  title: string;
  tier: FeatureTier;
  priority: PriorityLevel;
  slug: string;
  files: string[];
  filePath: string;     // path to the todo .md file
}

/** Complete wishlist analysis result */
export interface WishlistAnalysis {
  summary: CoverageSummary;
  gaps: GapEntry[];
  recommendations: GapEntry[];   // top 5 sorted by priorityScore
  warnings: string[];            // cross-reference issues, missing data, etc.
  generatedAt: string;           // ISO timestamp
}

/** Output format options */
export type OutputFormat = 'terminal' | 'markdown' | 'json';

/** CLI options for the wishlist command */
export interface WishlistOptions {
  tier?: FeatureTier;
  status?: 'shipped' | 'planned';
  sort?: 'priority' | 'effort' | 'value' | 'tier';
  output?: string;               // file path for Markdown output
  json?: boolean;
  verbose?: boolean;
  narrative?: boolean;
  all?: boolean;                  // include shipped features
}
