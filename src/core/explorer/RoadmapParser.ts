import { readFileSync } from 'node:fs';
import type { RoadmapPhase } from './types.js';

export interface RoadmapParseResult {
  phases: RoadmapPhase[];
  warnings: string[];
}

export class RoadmapParser {
  static parseFile(filePath: string): RoadmapParseResult {
    try {
      const content = readFileSync(filePath, 'utf-8');
      return RoadmapParser.parse(content);
    } catch {
      return { phases: [], warnings: [`RoadmapParser: File not found: ${filePath}`] };
    }
  }

  static parse(content: string): RoadmapParseResult {
    const phases: RoadmapPhase[] = [];
    const warnings: string[] = [];
    const lines = content.split('\n').map(l => l.replace(/\r$/, ''));

    // Pass 1: Parse detailed phase sections (### Phase {N}: {Name})
    const detailRegex = /^### Phase (\d+(?:\.\d+)?): (.+)$/;
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(detailRegex);
      if (!match) continue;

      try {
        const number = parseFloat(match[1]);
        const name = match[2].trim();
        let goal = '';
        const dependsOn: number[] = [];
        let featureSlug = '';
        let featureNumber: number | null = null;
        const successCriteria: string[] = [];
        let milestone = 'unknown';
        let planCount = 'TBD';
        let status = 'Unknown';
        let completed = false;

        // Scan lines after the heading until next heading or end
        for (let j = i + 1; j < lines.length; j++) {
          const line = lines[j];
          if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('---')) break;

          if (/^\s*\*\*Goal\*\*:/.test(line)) {
            goal = line.replace(/^\s*\*\*Goal\*\*:\s*/, '').trim();
          } else if (/\*\*Depends on\*?\*?:/.test(line)) {
            // Handle three format variants:
            // v2.1: **Depends on**: Phase 6, Phase 4
            // v2.2: **Depends on:** Phase 4, Phase 11
            // v2.3: **Depends on:** 27, 28  (bare numbers)
            const depField = line.replace(/.*\*\*Depends on\*?\*?:\*{0,2}\s*/, '').trim();
            if (depField && !/^none$/i.test(depField) && !/^v\d+\.\d+\s/i.test(depField)) {
              // Extract all numbers: either "Phase N" format or bare "N" format
              const depMatches = depField.matchAll(/(?:Phase\s+)?(\d+(?:\.\d+)?)/gi);
              for (const dm of depMatches) {
                dependsOn.push(parseFloat(dm[1]));
              }
            }
          } else if (line.includes('**Feature**:')) {
            const featureMatch = line.match(/#(\d+)\s+`([^`]+)`/);
            if (featureMatch) {
              featureNumber = parseInt(featureMatch[1], 10);
              featureSlug = featureMatch[2];
            }
          } else if (/^\s+\d+\.\s/.test(line) && successCriteria.length < 20) {
            // Success criteria numbered items (only after "Success Criteria" heading or **Feature** line containing it)
            const prevLines = lines.slice(Math.max(0, i), j + 1).join('\n');
            if (prevLines.includes('Success Criteria')) {
              successCriteria.push(line.replace(/^\s+\d+\.\s*/, '').trim());
            }
          } else if (/\*\*Plans\*\*:/.test(line)) {
            planCount = line.replace(/.*\*\*Plans\*\*:\s*/, '').trim();
          } else if (/\*\*Status\*\*:/.test(line)) {
            status = line.replace(/.*\*\*Status\*\*:\s*/, '').trim();
          }
        }

        // Determine milestone by scanning backwards for a milestone heading
        for (let k = i - 1; k >= 0; k--) {
          const msMatch = lines[k].match(/^### (v[\d.]+\s.+?)(?:\s*\(|$)/);
          if (msMatch) {
            milestone = msMatch[1].trim();
            break;
          }
          // Also match bullet milestones in the Milestones section
          const bulletMsMatch = lines[k].match(/^- \[[x ]\] \*\*(v[\d.]+\s.+?)\*\*\s*--/);
          if (bulletMsMatch) {
            milestone = bulletMsMatch[1].trim();
            break;
          }
        }

        // Determine completed from status or plan count
        if (status.toLowerCase().includes('complete') || status.toLowerCase().includes('shipped')) {
          completed = true;
        }

        phases.push({
          number, name, completed, goal, dependsOn,
          featureSlug, featureNumber, successCriteria,
          milestone, planCount, status,
        });
      } catch (err: any) {
        warnings.push(`RoadmapParser: Failed to parse phase entry near line ${i + 1}: ${err.message}`);
      }
    }

    // Pass 2: Parse collapsed phases from <details> blocks and milestone bullet items
    // Handles: - [x] Phase 1: Foundation ...  AND  - [x] **Phase 6: Intent-Aware ...
    const bulletRegex = /^- \[(x| )\] \*{0,2}Phase (\d+(?:\.\d+)?):?\s*(.+?)$/;
    let currentMilestone = 'unknown';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Track current milestone from summary or heading
      const summaryMatch = line.match(/^\[([x ])\] (v[\d.]+\s.+?)(?:\s*\(|$)/);
      if (summaryMatch) {
        currentMilestone = summaryMatch[2].trim();
      }
      // Also match <summary>[x] v1.0 Core Orchestrator ...
      const detailSummaryMatch = line.match(/<summary>\[([x ])\] (v[\d.]+\s.+?)(?:\s*\(|$)/);
      if (detailSummaryMatch) {
        currentMilestone = detailSummaryMatch[2].trim();
      }
      const headingMatch = line.match(/^### (v[\d.]+\s.+?)(?:\s*\(|$)/);
      if (headingMatch) {
        currentMilestone = headingMatch[1].trim();
      }

      const bulletMatch = line.match(bulletRegex);
      if (!bulletMatch) continue;

      try {
        const isComplete = bulletMatch[1] === 'x';
        const number = parseFloat(bulletMatch[2]);
        let name = bulletMatch[3].replace(/\*\*/g, '').trim();
        // Remove trailing parenthetical like "(3/3 plans)" and everything after --
        name = name.replace(/\s*\(\d+\/\d+ plans\).*$/, '').replace(/\s*--\s*.*$/, '').replace(/\s*\(#\d+.*$/, '').trim();

        // Skip if already parsed in Pass 1
        if (phases.some(p => p.number === number)) continue;

        phases.push({
          number,
          name,
          completed: isComplete,
          goal: '',
          dependsOn: [],
          featureSlug: '',
          featureNumber: null,
          successCriteria: [],
          milestone: currentMilestone,
          planCount: 'TBD',
          status: isComplete ? 'Complete' : 'Not started',
        });
      } catch (err: any) {
        warnings.push(`RoadmapParser: Failed to parse phase entry near line ${i + 1}: ${err.message}`);
      }
    }

    // Pass 3: Parse progress table for additional status/plan info
    const tableRowRegex = /^\|\s*(\d+(?:\.\d+)?)\.\s*(.+?)\s*\|/;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const tableMatch = line.match(tableRowRegex);
      if (!tableMatch) continue;

      try {
        const number = parseFloat(tableMatch[1]);
        const existing = phases.find(p => p.number === number);
        if (!existing) continue;

        // Best-effort column extraction: split on |, trim
        const cells = line.split('|').map(c => c.trim()).filter(c => c.length > 0);
        // cells[0] = "N. Name", cells[1..] = remaining columns
        // Handle both 5-column and 4-column formats
        if (cells.length >= 4) {
          // Try to find status and plan count
          for (const cell of cells.slice(1)) {
            if (/^\d+\//.test(cell)) {
              existing.planCount = cell;
            } else if (/complete|shipped|not started|in progress/i.test(cell)) {
              existing.status = cell;
              if (/complete|shipped/i.test(cell)) {
                existing.completed = true;
              }
            }
          }
        }
      } catch (err: any) {
        warnings.push(`RoadmapParser: Failed to parse phase entry near line ${i + 1}: ${err.message}`);
      }
    }

    // Sort by phase number
    phases.sort((a, b) => a.number - b.number);

    return { phases, warnings };
  }
}
