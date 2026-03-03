// src/core/quality/BugHunter.ts — Phase 34 Bug Hunter scanner engine

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'fs';
import { join, basename } from 'path';
import yaml from 'js-yaml';
import type { StateManager } from '../StateManager.js';
import type { Bug, Finding, ScanResult, BugSeverity, BugCategory } from './types.js';
import { SEVERITY_PRIORITY_MAP } from './types.js';
import { findPhaseDirectories, findVerificationFiles, generateBugSlug } from './helpers.js';

export class BugHunter {
  constructor(
    private projectRoot: string,
    private stateManager: StateManager,
  ) {}

  async scanMilestone(
    milestone: string,
    options?: { phase?: number; severity?: BugSeverity; rescan?: boolean; reportOnly?: boolean },
  ): Promise<ScanResult[]> {
    const dirs = findPhaseDirectories(this.projectRoot, milestone);
    const results: ScanResult[] = [];

    for (const { dir, phase, slug } of dirs) {
      if (options?.phase !== undefined && phase !== options.phase) continue;

      try {
        const result = await this.scanPhase(dir, phase, slug, milestone, {
          rescan: options?.rescan,
          reportOnly: options?.reportOnly,
        });
        results.push(result);
      } catch (err) {
        console.warn(`Warning: Failed to scan phase ${phase} (${slug}): ${(err as Error).message}`);
        results.push({ phase, slug, new_bugs: 0, existing: 0, resolved: 0, skipped: 0 });
      }
    }

    return results;
  }

  async scanPhase(
    phaseDir: string,
    phaseNumber: number,
    slug: string,
    milestone: string,
    options?: { rescan?: boolean; reportOnly?: boolean },
  ): Promise<ScanResult> {
    const verificationFiles = findVerificationFiles(phaseDir, phaseNumber);

    if (verificationFiles.length === 0) {
      return { phase: phaseNumber, slug, new_bugs: 0, existing: 0, resolved: 0, skipped: 0 };
    }

    let allFindings: Finding[] = [];
    for (const filePath of verificationFiles) {
      try {
        const content = readFileSync(filePath, 'utf-8');
        const findings = this.parseVerificationFile(content, phaseNumber, filePath);
        allFindings.push(...findings);
      } catch (err) {
        console.warn(`Warning: Failed to parse ${filePath}: ${(err as Error).message}`);
      }
    }

    const { newFindings, existing, resolved } = this.reconcileFindings(allFindings, milestone);

    let createdCount = 0;
    if (!options?.reportOnly && newFindings.length > 0) {
      const created = this.createBugFiles(newFindings, milestone);
      createdCount = created.length;
    } else {
      createdCount = newFindings.length;
    }

    return {
      phase: phaseNumber,
      slug,
      new_bugs: createdCount,
      existing,
      resolved,
      skipped: allFindings.length - newFindings.length - existing - resolved,
    };
  }

  parseVerificationFile(content: string, phaseNumber: number, filePath: string): Finding[] {
    const findings: Finding[] = [];

    // Strip code blocks to prevent false positives [H:C3-6]
    const strippedContent = content.replace(/```[\s\S]*?```/g, '');

    // Check for already-resolved markers in original content (before stripping)
    const resolvedMarkers = new Set<string>();
    const resolvedRegex = /<!-- BH-(\d+): RESOLVED/g;
    let resolvedMatch;
    while ((resolvedMatch = resolvedRegex.exec(content)) !== null) {
      resolvedMarkers.add(resolvedMatch[1]);
    }

    // Detect structural format [H:C1-5]
    const isStructural = strippedContent.includes('## Structural Verification') ||
                         strippedContent.includes('### 3-Level Artifact Check') ||
                         strippedContent.includes('Three-Level Artifact');

    // Helper to find closest section header
    const findSectionHeader = (text: string, position: number): string => {
      const lines = text.substring(0, position).split(/\r?\n/);
      for (let i = lines.length - 1; i >= 0; i--) {
        const headerMatch = lines[i].match(/^#{2,3}\s+(.+)/);
        if (headerMatch) return headerMatch[1].trim();
      }
      return `Phase ${phaseNumber} finding`;
    };

    // Helper to auto-classify category [H:C4-2]
    const classifyCategory = (text: string): BugCategory => {
      const lower = text.toLowerCase();
      if (lower.includes('regression')) return 'regression';
      if (lower.includes('performance') || lower.includes('slow') || lower.includes('memory')) return 'performance';
      if (lower.includes('test') || lower.includes('coverage')) return 'test-gap';
      if (lower.includes('integration') || lower.includes('seam') || lower.includes('connection')) return 'integration';
      if (lower.includes('spec') || lower.includes('ambiguous') || lower.includes('unclear')) return 'spec-ambiguity';
      if (lower.includes('edge') || lower.includes('boundary') || lower.includes('empty')) return 'edge-case';
      if (lower.includes('estimate') || lower.includes('budget') || lower.includes('time')) return 'estimation';
      if (lower.includes('tool') || lower.includes('config') || lower.includes('build')) return 'tooling';
      return 'integration';
    };

    // Helper to generate title [H:C4-1]
    const generateTitle = (text: string): string => {
      const title = text.replace(/\*\*/g, '').replace(/\n/g, ' ').trim().slice(0, 80);
      if (!title) return `Untitled finding from Phase ${phaseNumber}`;
      return title;
    };

    // (a) Verdict pattern: **Verdict:** FAIL|WARN
    const verdictRegex = /\*\*Verdict:\*\*\s*(FAIL|WARN)/gi;
    let match;
    while ((match = verdictRegex.exec(strippedContent)) !== null) {
      const verdict = match[1].toUpperCase();
      const header = findSectionHeader(strippedContent, match.index);
      const severity: BugSeverity = verdict === 'FAIL' ? 'major' : 'minor';
      const description = strippedContent.substring(match.index, match.index + 200).trim();

      findings.push({
        type: 'verdict',
        source_phase: phaseNumber,
        source_criterion: header,
        severity,
        category: classifyCategory(header + ' ' + description),
        title: generateTitle(`${verdict}: ${header}`),
        description,
        source_file: filePath,
      });
    }

    // (b) Success criteria pattern: numbered criteria with FAIL|WARN
    const criteriaRegex = /^\d+\.\s+.*?—\s+\*\*(FAIL|WARN)\*\*/gm;
    while ((match = criteriaRegex.exec(strippedContent)) !== null) {
      const verdict = match[1].toUpperCase();
      const severity: BugSeverity = verdict === 'FAIL' ? 'major' : 'minor';
      const lineText = match[0];
      const header = findSectionHeader(strippedContent, match.index);

      findings.push({
        type: 'criteria',
        source_phase: phaseNumber,
        source_criterion: header,
        severity,
        category: classifyCategory(header + ' ' + lineText),
        title: generateTitle(lineText),
        description: lineText,
        source_file: filePath,
      });
    }

    // (c) BOM mismatch pattern
    const bomRegex = /\|\s*(MISMATCH|MISSING)\s*\|/gi;
    while ((match = bomRegex.exec(strippedContent)) !== null) {
      const type = match[1].toUpperCase();
      const lineStart = strippedContent.lastIndexOf('\n', match.index) + 1;
      const lineEnd = strippedContent.indexOf('\n', match.index);
      const lineText = strippedContent.substring(lineStart, lineEnd === -1 ? undefined : lineEnd).trim();

      findings.push({
        type: 'bom',
        source_phase: phaseNumber,
        source_criterion: 'BOM Compliance',
        severity: 'major',
        category: classifyCategory(lineText),
        title: generateTitle(`BOM ${type}: ${lineText}`),
        description: lineText,
        source_file: filePath,
      });
    }

    // (d) Deferred items
    const deferredRegex = /## .*[Dd]eferred.*\r?\n([\s\S]*?)(?=\r?\n## |$)/;
    const deferredMatch = strippedContent.match(deferredRegex);
    if (deferredMatch) {
      const deferredLines = deferredMatch[1].split(/\r?\n/);
      for (const line of deferredLines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          const itemText = trimmed.substring(2).trim();
          if (itemText) {
            findings.push({
              type: 'deferred',
              source_phase: phaseNumber,
              source_criterion: 'Deferred Items',
              severity: 'minor',
              category: classifyCategory(itemText),
              title: generateTitle(itemText),
              description: itemText,
              source_file: filePath,
            });
          }
        }
      }
    }

    // (e) Structural format inline markers [H:C1-5]
    if (isStructural) {
      const structuralRegex = /(?:FAIL|WARN|WARNING|MISSING|INCOMPLETE)[:\s]/gi;
      while ((match = structuralRegex.exec(strippedContent)) !== null) {
        // Avoid duplicating findings already captured by earlier patterns
        const nearbyText = strippedContent.substring(
          Math.max(0, match.index - 100),
          Math.min(strippedContent.length, match.index + 100),
        );

        // Skip if this region was already captured
        const alreadyCaptured = findings.some(f =>
          f.description && nearbyText.includes(f.description.slice(0, 50)),
        );
        if (alreadyCaptured) continue;

        const header = findSectionHeader(strippedContent, match.index);
        const marker = match[0].trim().replace(/[:\s]$/, '').toUpperCase();
        const severity: BugSeverity = (marker === 'FAIL' || marker === 'MISSING') ? 'major' : 'minor';

        // Extract surrounding sentence
        const sentenceStart = strippedContent.lastIndexOf('.', match.index);
        const sentenceEnd = strippedContent.indexOf('.', match.index + match[0].length);
        const sentence = strippedContent.substring(
          sentenceStart === -1 ? Math.max(0, match.index - 80) : sentenceStart + 1,
          sentenceEnd === -1 ? Math.min(strippedContent.length, match.index + 120) : sentenceEnd + 1,
        ).trim();

        findings.push({
          type: 'verdict',
          source_phase: phaseNumber,
          source_criterion: header,
          severity,
          category: classifyCategory(header + ' ' + sentence),
          title: generateTitle(`${marker}: ${sentence}`),
          description: sentence,
          source_file: filePath,
        });
      }
    }

    // (f) User Decisions section — accepted WARNs that need tracking
    const userDecisionsRegex = /## User Decisions\r?\n([\s\S]*?)(?=\r?\n## |$)/;
    const userDecisionsMatch = strippedContent.match(userDecisionsRegex);
    if (userDecisionsMatch) {
      const section = userDecisionsMatch[1];

      // Bullet-list format: "- **WARN-XX / ID**: description — accepted because reason"
      const bulletRegex = /^[-*]\s+\*\*([^*]+)\*\*[:\s]+([\s\S]*?)(?=\r?\n[-*]\s+\*\*|\r?\n\r?\n|$)/gm;
      let udMatch;
      while ((udMatch = bulletRegex.exec(section)) !== null) {
        const id = udMatch[1].trim();
        const body = udMatch[2].trim();
        const lower = body.toLowerCase();
        if (lower.includes('fixed during verification') || lower.includes('false positive')) continue;
        const severity: BugSeverity = lower.includes('defer') ? 'minor' : 'cosmetic';
        findings.push({
          type: 'user-decision',
          source_phase: phaseNumber,
          source_criterion: `User Decisions: ${id}`,
          severity,
          category: classifyCategory(id + ' ' + body),
          title: generateTitle(`Accepted WARN: ${id}`),
          description: body,
          source_file: filePath,
        });
      }

      // Table format: "| ID | Status | Decision |"
      const tableRows = section.split(/\r?\n/).filter(line => line.includes('|') && !line.match(/^\s*\|[-\s|]+\|\s*$/) && !line.match(/^\s*\|.*Status.*\|/i));
      for (const row of tableRows) {
        const cells = row.split('|').map(c => c.trim()).filter(Boolean);
        if (cells.length < 2) continue;
        const id = cells[0].replace(/\*\*/g, '');
        const rest = cells.slice(1).join(' ');
        const lower = rest.toLowerCase();
        if (lower.includes('fixed during verification') || lower.includes('false positive')) continue;
        // Only capture if row contains WARN-like content
        if (!id.match(/WARN|warn|W\d/i) && !lower.includes('accepted') && !lower.includes('defer')) continue;
        const severity: BugSeverity = lower.includes('defer') ? 'minor' : 'cosmetic';
        findings.push({
          type: 'user-decision',
          source_phase: phaseNumber,
          source_criterion: `User Decisions: ${id}`,
          severity,
          category: classifyCategory(id + ' ' + rest),
          title: generateTitle(`Accepted WARN: ${id}`),
          description: rest,
          source_file: filePath,
        });
      }
    }

    // (g) Gaps table — structured gap findings with severity and REQ-ID
    const gapsRegex = /## Gaps\r?\n([\s\S]*?)(?=\r?\n## |$)/;
    const gapsMatch = strippedContent.match(gapsRegex);
    if (gapsMatch) {
      const section = gapsMatch[1];
      if (!section.toLowerCase().includes('no gaps identified')) {
        const gapRows = section.split(/\r?\n/).filter(line => line.includes('|') && !line.match(/^\s*\|[-\s|]+\|\s*$/) && !line.match(/^\s*\|.*REQ.*Severity.*\|/i) && !line.match(/^\s*\|.*Gap.*\|.*Severity.*\|/i));
        for (const row of gapRows) {
          const cells = row.split('|').map(c => c.trim()).filter(Boolean);
          if (cells.length < 2) continue;
          const reqId = cells[0].replace(/\*\*/g, '');
          const description = cells.slice(1).join(' — ');
          // Find severity cell
          const severityCell = cells.find(c => /critical|major|minor|warning|cosmetic/i.test(c));
          let severity: BugSeverity = 'minor';
          if (severityCell) {
            const sLower = severityCell.toLowerCase();
            if (sLower.includes('critical')) severity = 'critical';
            else if (sLower.includes('major')) severity = 'major';
            else if (sLower.includes('cosmetic')) severity = 'cosmetic';
            else severity = 'minor'; // 'warning' → minor
          }
          findings.push({
            type: 'gap',
            source_phase: phaseNumber,
            source_criterion: `Gaps: ${reqId}`,
            severity,
            category: classifyCategory(description),
            title: generateTitle(`Gap: ${reqId}`),
            description,
            source_file: filePath,
          });
        }
      }
    }

    return findings;
  }

  reconcileFindings(
    findings: Finding[],
    milestone: string,
  ): { newFindings: Finding[]; existing: number; resolved: number } {
    const newFindings: Finding[] = [];
    let existing = 0;
    let resolved = 0;

    const resolvedDir = join(this.projectRoot, '.planning', 'bugs', 'resolved');
    const hasResolvedDir = existsSync(resolvedDir);

    for (const finding of findings) {
      // Check if bug already exists in DB
      if (this.stateManager.bugExists(finding.source_phase, finding.source_criterion)) {
        existing++;
        continue;
      }

      // Check resolved directory for matching bugs
      if (hasResolvedDir) {
        try {
          const resolvedFiles = readdirSync(resolvedDir);
          const isResolved = resolvedFiles.some(f => {
            if (!f.endsWith('.md')) return false;
            try {
              const content = readFileSync(join(resolvedDir, f), 'utf-8');
              return content.includes(`source_phase: ${finding.source_phase}`) &&
                     content.includes(`source_criterion: "${finding.source_criterion}"`);
            } catch { return false; }
          });
          if (isResolved) {
            resolved++;
            continue;
          }
        } catch { /* ignore read errors */ }
      }

      newFindings.push(finding);
    }

    return { newFindings, existing, resolved };
  }

  createBugFiles(findings: Finding[], milestone: string): string[] {
    const created: string[] = [];
    const bugsOpenDir = join(this.projectRoot, '.planning', 'bugs', 'open');
    mkdirSync(bugsOpenDir, { recursive: true });

    for (const finding of findings) {
      try {
        const bugId = this.stateManager.getNextBugId();
        const slug = generateBugSlug(finding.title);
        const filename = `${bugId}-${slug}.md`;
        const filePath = join(bugsOpenDir, filename);
        const now = Date.now();
        const isoNow = new Date(now).toISOString();

        const frontmatter: Record<string, any> = {
          id: bugId,
          title: finding.title,
          severity: finding.severity,
          priority: SEVERITY_PRIORITY_MAP[finding.severity],
          category: finding.category,
          status: 'open',
          source_phase: finding.source_phase,
          source_criterion: finding.source_criterion,
          source_file: finding.source_file,
          affects: [],
          milestone,
          created_at: isoNow,
          updated_at: isoNow,
        };

        const body = `
## Description

${finding.description}

## Root Cause Analysis

<!-- REQUIRED for resolution. Fill before running \`sn bug resolve\`. -->

**Category:** ${finding.category}
**Root Cause:**
**Contributing Factors:**
-

## Fix Process

<!-- REQUIRED for resolution. Document the approach taken. -->

### Approach Chosen


### Implementation


## Regression Guard

<!-- REQUIRED for resolution. At least one guard. -->

- **Type:**
- **Reference:**
- **Description:**

## Timeline

- ${isoNow} | Created | bug-hunter
`;

        const fileContent = '---\n' + yaml.dump(frontmatter, { lineWidth: -1 }) + '---\n' + body;
        writeFileSync(filePath, fileContent, 'utf-8');

        // Insert into StateManager
        this.stateManager.insertBug({
          id: bugId,
          title: finding.title,
          severity: finding.severity,
          priority: SEVERITY_PRIORITY_MAP[finding.severity],
          category: finding.category,
          status: 'open',
          source_phase: finding.source_phase,
          source_criterion: finding.source_criterion,
          source_file: finding.source_file,
          affects: [],
          milestone,
          description: finding.description,
          root_cause: null,
          fix_approach: null,
          regression_guard: null,
          created_at: now,
          updated_at: now,
        });

        this.stateManager.insertBugTimelineEvent(bugId, 'Created by sn bug-hunt scan', 'bug-hunter');

        created.push(filePath);
      } catch (err) {
        console.warn(`Warning: Failed to create bug for "${finding.title}": ${(err as Error).message}`);
      }
    }

    return created;
  }
}
