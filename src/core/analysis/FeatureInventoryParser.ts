import fs from 'node:fs';
import path from 'node:path';
import type {
  FeatureRecord,
  FeatureTier,
  FeatureStatus,
  TodoMetadata,
  CoverageSummary,
  PriorityLevel,
} from './types.js';

const VALID_TIERS: FeatureTier[] = ['public', 'pro', 'private'];
const VALID_PRIORITIES: PriorityLevel[] = ['high', 'medium', 'low'];

/**
 * Parses FEATURE-GUIDELINES.md, ROADMAP.md, and todo files to build
 * a complete feature inventory with cross-referenced metadata.
 */
export class FeatureInventoryParser {
  private warnings: string[] = [];

  constructor(private projectRoot: string) {}

  /** Return accumulated warnings from parsing operations */
  getWarnings(): string[] {
    return [...this.warnings];
  }

  /**
   * Parse FEATURE-GUIDELINES.md into an array of FeatureRecord objects.
   * Handles two table schemas:
   *   - Shipped section: | # | Feature | Requirement | Status | Tier |
   *   - Planned section: | # | Feature | Slug | Tier | Status | Rationale |
   */
  parseFeatureGuidelines(): FeatureRecord[] {
    const filePath = path.join(this.projectRoot, '.planning', 'FEATURE-GUIDELINES.md');
    if (!fs.existsSync(filePath)) {
      throw new Error(`FEATURE-GUIDELINES.md not found at ${filePath}. Run from the SpecNode project root.`);
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');
    const records: FeatureRecord[] = [];

    let currentSection: 'shipped' | 'planned' | null = null;
    let currentCategory = '';
    let expectedCols = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNumber = i + 1;

      // Detect section headers using substring matching (not exact equality)
      if (line.includes('Shipped Features')) {
        currentSection = 'shipped';
        expectedCols = 5; // | # | Feature | Requirement | Status | Tier |
        continue;
      }
      if (line.includes('Planned Features')) {
        currentSection = 'planned';
        expectedCols = 6; // | # | Feature | Slug | Tier | Status | Rationale |
        continue;
      }

      // Track category (### subsection headers)
      if (line.startsWith('### ')) {
        currentCategory = line.replace(/^###\s+/, '').trim();
        continue;
      }

      // Skip non-table lines
      if (!line.startsWith('|') || currentSection === null) continue;

      // Skip separator rows (|---|)
      if (line.includes('---|')) continue;

      // Split cells
      const cells = line.split('|').map(c => c.trim()).filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);

      // Skip header rows (first cell is '#' or 'Feature' etc.)
      if (cells.length > 0 && (cells[0] === '#' || cells[0] === '')) continue;

      // Validate column count
      if (cells.length !== expectedCols) {
        this.warnings.push(`Skipped malformed row at line ${lineNumber}: expected ${expectedCols} columns, got ${cells.length}`);
        continue;
      }

      // Parse feature number — handle ranges with en-dash (U+2013) and ASCII hyphen
      const numStr = cells[0].trim();
      const rangeMatch = numStr.match(/(\d+)[–\-](\d+)/);
      const featureNumber = rangeMatch ? parseInt(rangeMatch[1], 10) : parseInt(numStr, 10);
      if (isNaN(featureNumber)) continue;

      const featureName = cells[1].trim();

      let record: FeatureRecord;

      if (currentSection === 'shipped') {
        // Shipped schema: | # | Feature | Requirement | Status | Tier |
        const requirement = cells[2].trim() || null;
        const statusRaw = cells[3].trim();
        const tierRaw = cells[4].trim();

        const { status, shippedVersion } = this.parseStatus(statusRaw);
        const tier = this.parseTier(tierRaw, lineNumber);

        record = {
          number: featureNumber,
          name: featureName,
          slug: '',
          tier,
          status,
          shippedVersion,
          requirement,
          rationale: null,
          category: currentCategory,
          phaseNumber: null,
        };
      } else {
        // Planned schema: | # | Feature | Slug | Tier | Status | Rationale |
        const slug = cells[2].trim().replace(/`/g, '');
        const tierRaw = cells[3].trim();
        const statusRaw = cells[4].trim();
        const rationale = cells[5]?.trim() || null;

        const { status, shippedVersion } = this.parseStatus(statusRaw);
        const tier = this.parseTier(tierRaw, lineNumber);

        record = {
          number: featureNumber,
          name: featureName,
          slug,
          tier,
          status,
          shippedVersion,
          requirement: null,
          rationale,
          category: currentCategory,
          phaseNumber: null,
        };
      }

      records.push(record);
    }

    // Sort by feature number
    records.sort((a, b) => a.number - b.number);
    return records;
  }

  /**
   * Parse todo frontmatter from .planning/todos/pending/*.md files.
   */
  parseTodoFiles(): TodoMetadata[] {
    const todosDir = path.join(this.projectRoot, '.planning', 'todos', 'pending');
    if (!fs.existsSync(todosDir)) return [];

    const files = fs.readdirSync(todosDir).filter(f => f.endsWith('.md'));
    const todos: TodoMetadata[] = [];

    for (const file of files) {
      const filePath = path.join(todosDir, file);
      const content = fs.readFileSync(filePath, 'utf-8');

      // Extract YAML frontmatter between first --- and second ---
      const parts = content.split('---');
      if (parts.length < 3) continue;
      const frontmatter = parts[1];

      const lines = frontmatter.split('\n');
      let featureNumber = NaN;
      let title = '';
      let tier: FeatureTier = 'public';
      let priority: PriorityLevel = 'medium';
      let slug = '';
      const todoFiles: string[] = [];
      let parsingFiles = false;

      for (const line of lines) {
        // Check for array items (files list)
        const arrayMatch = line.match(/^\s+-\s+(.*)$/);
        if (arrayMatch && parsingFiles) {
          todoFiles.push(arrayMatch[1].trim());
          continue;
        }

        // Stop parsing files array when we hit a new key
        const kvMatch = line.match(/^(\w+):\s*(.*)$/);
        if (kvMatch) {
          parsingFiles = false;
          const key = kvMatch[1];
          const value = kvMatch[2].trim().replace(/^["']|["']$/g, '');

          switch (key) {
            case 'feature':
              featureNumber = parseInt(value, 10);
              break;
            case 'title':
              title = value;
              break;
            case 'tier':
              tier = VALID_TIERS.includes(value as FeatureTier) ? value as FeatureTier : 'public';
              break;
            case 'priority':
              priority = VALID_PRIORITIES.includes(value as PriorityLevel) ? value as PriorityLevel : 'medium';
              break;
            case 'slug':
              slug = value;
              break;
            case 'files':
              parsingFiles = true;
              break;
          }
        }
      }

      if (isNaN(featureNumber)) continue;

      todos.push({
        featureNumber,
        title,
        tier,
        priority,
        slug,
        files: todoFiles,
        filePath,
      });
    }

    return todos;
  }

  /**
   * Parse ROADMAP.md to extract phase dependency chains.
   * Returns Map<phaseNumber, dependencyPhaseNumbers[]>.
   */
  parseRoadmapDependencies(): Map<number, number[]> {
    const filePath = path.join(this.projectRoot, '.planning', 'ROADMAP.md');
    if (!fs.existsSync(filePath)) return new Map();

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');
    const dependencies = new Map<number, number[]>();

    let currentPhase: number | null = null;

    for (const line of lines) {
      // Match phase headers in multiple formats
      const phaseHeaderMatch = line.match(/\*\*Phase\s+(\d+)[:.]\s/) ||
        line.match(/^###\s+Phase\s+(\d+)/) ||
        line.match(/- \[.\] \*\*Phase\s+(\d+)[:.]?\s/);

      if (phaseHeaderMatch) {
        currentPhase = parseInt(phaseHeaderMatch[1], 10);
        if (!dependencies.has(currentPhase)) {
          dependencies.set(currentPhase, []);
        }
      }

      // Look for "Depends on:" lines
      if (currentPhase !== null && line.toLowerCase().includes('depends on')) {
        const depMatches = line.matchAll(/Phase\s+(\d+)/gi);
        const deps: number[] = [];
        for (const match of depMatches) {
          deps.push(parseInt(match[1], 10));
        }
        if (deps.length > 0) {
          dependencies.set(currentPhase, deps);
        }
      }
    }

    return dependencies;
  }

  /**
   * Enrich features with phase assignments from ROADMAP.md.
   * Also corrects stale status: features in completed phases are marked 'shipped'.
   */
  enrichWithPhaseAssignments(features: FeatureRecord[]): FeatureRecord[] {
    const filePath = path.join(this.projectRoot, '.planning', 'ROADMAP.md');
    if (!fs.existsSync(filePath)) return features;

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');

    // Build phase-to-feature mapping and completion status
    const phaseFeatures = new Map<number, number[]>();
    const completedPhases = new Set<number>();
    let currentPhase: number | null = null;

    for (const line of lines) {
      const phaseMatch = line.match(/\*\*Phase\s+(\d+)[:.]\s/) ||
        line.match(/^###\s+Phase\s+(\d+)/) ||
        line.match(/- \[.\] \*\*Phase\s+(\d+)[:.]?\s/);

      if (phaseMatch) {
        currentPhase = parseInt(phaseMatch[1], 10);
        if (!phaseFeatures.has(currentPhase)) {
          phaseFeatures.set(currentPhase, []);
        }
        // Check if phase is completed
        if (line.includes('[x]') || line.toLowerCase().includes('completed')) {
          completedPhases.add(currentPhase);
        }
      }

      if (currentPhase !== null) {
        // Extract feature numbers from (#N) patterns
        const featureNumMatches = line.matchAll(/\(#(\d+)/g);
        for (const match of featureNumMatches) {
          const featureNum = parseInt(match[1], 10);
          const existing = phaseFeatures.get(currentPhase) || [];
          if (!existing.includes(featureNum)) {
            existing.push(featureNum);
            phaseFeatures.set(currentPhase, existing);
          }
        }

        // Extract slugs from backtick patterns like `wishlist-basic`
        const slugMatches = line.matchAll(/`([a-z][a-z0-9-]+)`/g);
        for (const match of slugMatches) {
          const slug = match[1];
          const matchedFeature = features.find(f => f.slug === slug && f.phaseNumber === null);
          if (matchedFeature) {
            // Only assign if no feature number match already assigned this phase
            const existing = phaseFeatures.get(currentPhase) || [];
            if (!existing.includes(matchedFeature.number)) {
              existing.push(matchedFeature.number);
              phaseFeatures.set(currentPhase, existing);
            }
          }
        }
      }
    }

    // Assign phase numbers and correct stale status
    for (const [phaseNum, featureNums] of phaseFeatures) {
      for (const featureNum of featureNums) {
        const feature = features.find(f => f.number === featureNum);
        if (feature) {
          feature.phaseNumber = phaseNum;
          // Correct stale status for completed phases
          if (completedPhases.has(phaseNum) && feature.status === 'planned') {
            feature.status = 'shipped';
          }
        }
      }
    }

    return features;
  }

  /**
   * Compute coverage summary statistics from parsed features.
   */
  computeCoverageSummary(features: FeatureRecord[]): CoverageSummary {
    const shipped = features.filter(f => f.status === 'shipped').length;
    const planned = features.filter(f => f.status === 'planned').length;
    const unknown = features.filter(f => f.status === 'unknown').length;
    const total = features.length;

    const byTier = {
      public: { shipped: 0, planned: 0, total: 0 },
      pro: { shipped: 0, planned: 0, total: 0 },
      private: { shipped: 0, planned: 0, total: 0 },
    };

    for (const f of features) {
      const tierGroup = byTier[f.tier];
      if (tierGroup) {
        tierGroup.total++;
        if (f.status === 'shipped') tierGroup.shipped++;
        else if (f.status === 'planned') tierGroup.planned++;
      }
    }

    return {
      totalFeatures: total,
      shippedFeatures: shipped,
      plannedFeatures: planned,
      unknownFeatures: unknown,
      coveragePercent: total > 0 ? Math.round((shipped / total) * 1000) / 10 : 0,
      byTier,
    };
  }

  /**
   * Cross-reference features against todos to find inconsistencies.
   * Only warns about planned features missing todos (not shipped features).
   */
  crossReference(features: FeatureRecord[], todos: TodoMetadata[]): string[] {
    const warnings: string[] = [];
    const featureNumbers = new Set(features.map(f => f.number));
    const todoFeatureNumbers = new Set(todos.map(t => t.featureNumber));

    // Warn about planned features without todo files
    for (const feature of features) {
      if (feature.status === 'planned' && !todoFeatureNumbers.has(feature.number)) {
        warnings.push(`Feature #${feature.number} '${feature.name}' has no pending todo file`);
      }
    }

    // Warn about todos referencing unknown features
    for (const todo of todos) {
      if (!featureNumbers.has(todo.featureNumber)) {
        warnings.push(`Todo file for feature #${todo.featureNumber} references unknown feature`);
      }
    }

    return warnings;
  }

  // ---- Private helpers ----

  private parseStatus(raw: string): { status: FeatureStatus; shippedVersion: string | null } {
    const cleaned = raw.trim();
    if (cleaned.toLowerCase().startsWith('shipped')) {
      const versionMatch = cleaned.match(/v[\d.]+/);
      return { status: 'shipped', shippedVersion: versionMatch ? versionMatch[0] : null };
    }
    if (cleaned.toLowerCase() === 'planned') {
      return { status: 'planned', shippedVersion: null };
    }
    return { status: 'unknown', shippedVersion: null };
  }

  private parseTier(raw: string, lineNumber: number): FeatureTier {
    const normalized = raw.toLowerCase().replace(/\*/g, '').trim();
    if (VALID_TIERS.includes(normalized as FeatureTier)) {
      return normalized as FeatureTier;
    }
    this.warnings.push(`Invalid tier '${raw}' at line ${lineNumber}, defaulting to 'public'`);
    return 'public';
  }
}
