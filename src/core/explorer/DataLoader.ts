import { join } from 'node:path';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import type { ProjectSnapshot, PhaseInfo, MilestoneInfo, ActivityEntry, AgentRunInfo, MoaRunInfo, SkillEntry } from './types.js';
import type { StateManager } from '../StateManager.js';
import { ExtensionRegistry } from '../extensions/ExtensionRegistry.js';
import type { MapperEngine } from '../mapper/MapperEngine.js';
import type { RepomapEntry, SymbolInfo } from '../mapper/types.js';
import { RoadmapParser } from './RoadmapParser.js';

export class DataLoader {
  private cachedSnapshot: ProjectSnapshot | null = null;

  constructor(
    private stateManager: StateManager,
    private projectRoot: string,
    private mapperEngine?: MapperEngine
  ) {}

  load(): ProjectSnapshot {
    const warnings: string[] = [];

    // Load project
    let project: ProjectSnapshot['project'] = null;
    try {
      const p = this.stateManager.getProject();
      if (p) {
        project = { id: p.id, name: p.name, createdAt: p.created_at };
      }
    } catch (err: any) {
      warnings.push(`DataLoader: getProject failed: ${err.message}`);
    }

    // Load milestones
    let rawMilestones: Array<{ id: string; project_id: string; name: string; status: string }> = [];
    try {
      rawMilestones = this.stateManager.getMilestones();
    } catch (err: any) {
      warnings.push(`DataLoader: getMilestones failed: ${err.message}`);
    }

    // Load phases
    let rawPhases: Array<{ id: string; milestone_id: string; name: string; status: string; tightness_score: number | null; review_metadata: string | null }> = [];
    try {
      rawPhases = this.stateManager.getPhases();
    } catch (err: any) {
      warnings.push(`DataLoader: getPhases failed: ${err.message}`);
    }

    // Load dag nodes
    let dagNodes: ProjectSnapshot['dagNodes'] = [];
    try {
      dagNodes = this.stateManager.getDagNodes();
    } catch (err: any) {
      warnings.push(`DataLoader: getDagNodes failed: ${err.message}`);
    }

    // Enrich phases with node counts
    const phases: PhaseInfo[] = rawPhases.map(rp => {
      const phaseNodes = dagNodes.filter(n => n.phase_id === rp.id);
      return {
        id: rp.id,
        milestoneId: rp.milestone_id,
        name: rp.name,
        status: rp.status,
        tightnessScore: rp.tightness_score,
        reviewMetadata: rp.review_metadata,
        nodeCount: phaseNodes.length,
        successCount: phaseNodes.filter(n => n.status === 'success').length,
        failedCount: phaseNodes.filter(n => n.status === 'failed').length,
        pendingCount: phaseNodes.filter(n => n.status !== 'success' && n.status !== 'failed').length,
      };
    });

    // Enrich milestones with phase counts
    const milestones: MilestoneInfo[] = rawMilestones.map(rm => {
      const milestonePhases = rawPhases.filter(rp => rp.milestone_id === rm.id);
      const completedPhases = milestonePhases.filter(rp => {
        const phaseNodes = dagNodes.filter(n => n.phase_id === rp.id);
        return phaseNodes.length > 0 && phaseNodes.every(n => n.status === 'success');
      });
      return {
        id: rm.id,
        projectId: rm.project_id,
        name: rm.name,
        status: rm.status,
        phaseCount: milestonePhases.length,
        completedPhaseCount: completedPhases.length,
      };
    });

    // Parse roadmap
    let roadmapPhases: ProjectSnapshot['roadmapPhases'] = [];
    try {
      const result = RoadmapParser.parseFile(join(this.projectRoot, '.planning', 'ROADMAP.md'));
      roadmapPhases = result.phases;
      warnings.push(...result.warnings);
    } catch (err: any) {
      warnings.push(`DataLoader: parseRoadmap failed: ${err.message}`);
    }

    const snapshot: ProjectSnapshot = {
      project,
      milestones,
      phases,
      dagNodes,
      roadmapPhases,
      healthMetrics: null,
      repomapEntries: null,
      warnings,
      loadedAt: Date.now(),
    };

    this.cachedSnapshot = snapshot;
    return snapshot;
  }

  loadRepomapEntries(): RepomapEntry[] {
    try {
      if (this.mapperEngine) {
        return this.mapperEngine.getEntries();
      }
      // Fallback: parse from StateManager
      const rows = this.stateManager.getRepomapEntries();
      return rows.map(row => {
        let symbols: SymbolInfo[] = [];
        try {
          symbols = row.symbols ? (JSON.parse(row.symbols) as SymbolInfo[]) : [];
        } catch {
          symbols = [];
        }
        let imports: string[] = [];
        try {
          imports = row.imports ? (JSON.parse(row.imports) as string[]) : [];
        } catch {
          imports = [];
        }
        return {
          path: row.path,
          relativePath: row.path,
          hash: row.hash,
          tokens: row.tokens,
          symbols,
          depthLevel: (row.depth_level as 'structural' | 'symbol') ?? 'structural',
          imports,
          connectivityScore: row.connectivity_score,
          updatedAt: row.updated_at,
        };
      });
    } catch {
      return [];
    }
  }

  loadActivityLog(): ActivityEntry[] {
    try {
      const entries: ActivityEntry[] = [];

      // Pull lifecycle transitions from DB
      const modes = this.stateManager.getAllCurrentModes();
      for (const m of modes) {
        const history = this.stateManager.getLifecycleHistory(m.phase_number);
        for (const h of history) {
          const modeMap: Record<string, ActivityEntry['type']> = {
            discuss: 'discuss', plan: 'plan', execute: 'execute',
            verify: 'verify', ship: 'ship', shipped: 'ship',
          };
          const type = modeMap[h.mode] ?? 'plan';
          entries.push({
            timestamp: new Date(h.transitioned_at).getTime(),
            type,
            phaseNumber: h.phase_number,
            description: `Phase ${h.phase_number} → ${h.mode}`,
          });
        }
      }

      // Scan phase directories for file timestamps
      try {
        const phasesDir = join(this.projectRoot, '.planning', 'phases');
        const dirs = readdirSync(phasesDir, { withFileTypes: true }).filter(d => d.isDirectory());
        for (const dir of dirs) {
          const phaseMatch = dir.name.match(/^(\d+)/);
          if (!phaseMatch) continue;
          const phaseNum = parseInt(phaseMatch[1], 10);
          const dirPath = join(phasesDir, dir.name);
          const files = readdirSync(dirPath).filter(f => f.endsWith('.md'));
          for (const file of files) {
            try {
              const stat = statSync(join(dirPath, file));
              const typeFromFile = file.includes('PLAN') ? 'plan'
                : file.includes('RESEARCH') ? 'discuss'
                : file.includes('SUMMARY') ? 'verify'
                : file.includes('VERIFICATION') ? 'verify'
                : null;
              if (typeFromFile) {
                entries.push({
                  timestamp: stat.mtimeMs,
                  type: typeFromFile as ActivityEntry['type'],
                  phaseNumber: phaseNum,
                  description: `${file} created for Phase ${phaseNum}`,
                });
              }
            } catch {
              // skip unreadable files
            }
          }
        }
      } catch {
        // .planning/phases/ may not exist
      }

      entries.sort((a, b) => b.timestamp - a.timestamp);
      return entries;
    } catch {
      return [];
    }
  }

  loadAgentRuns(): { subagentRuns: AgentRunInfo[]; moaRuns: MoaRunInfo[] } {
    try {
      const rawSubs = this.stateManager.getSubagentRuns(50);
      const subagentRuns: AgentRunInfo[] = rawSubs.map(r => ({
        id: r.id,
        name: r.name,
        model: r.model,
        provider: r.provider,
        strategy: r.strategy,
        status: r.status,
        durationMs: r.duration_ms,
        inputTokens: r.input_tokens,
        outputTokens: r.output_tokens,
        createdAt: r.created_at,
        error: r.error,
      }));

      const rawMoa = this.stateManager.getMoaRuns(50);
      const moaRuns: MoaRunInfo[] = rawMoa.map(r => ({
        id: r.id,
        status: r.status,
        layerCount: r.layer_count,
        totalProposals: r.total_proposals,
        inputTokens: r.input_tokens,
        outputTokens: r.output_tokens,
        durationMs: r.duration_ms,
        createdAt: r.created_at,
      }));

      return { subagentRuns, moaRuns };
    } catch {
      return { subagentRuns: [], moaRuns: [] };
    }
  }

  loadSkills(): SkillEntry[] {
    try {
      // Collect skill directories: registered module paths + core defaults
      const skillDirs: string[] = [];

      // 1. Add module-registered skill paths from ExtensionRegistry
      // [H:38-3] No try/catch needed — getInstance() always returns a valid instance
      // (creates new one if null). It cannot throw.
      const registeredPaths = ExtensionRegistry.getInstance().getSkillPaths();
      skillDirs.push(...registeredPaths);

      // 2. Add core default paths (monorepo layout first, then standalone)
      const monorepoSkillsDir = join(this.projectRoot, 'packages', 'core', 'skills');
      const standaloneSkillsDir = join(this.projectRoot, 'skills');

      if (existsSync(monorepoSkillsDir)) {
        skillDirs.push(monorepoSkillsDir);
      } else if (existsSync(standaloneSkillsDir)) {
        skillDirs.push(standaloneSkillsDir);
      }

      // 3. Scan all skill directories and collect entries
      const skills: SkillEntry[] = [];
      const seen = new Set<string>(); // deduplicate by skill name

      for (const skillsDir of skillDirs) {
        if (!existsSync(skillsDir)) continue;
        try {
          const dirs = readdirSync(skillsDir, { withFileTypes: true })
            .filter(d => d.isDirectory() && d.name.startsWith('sn-'));
          for (const dir of dirs) {
            const name = dir.name.replace(/^sn-/, '');
            if (seen.has(name)) continue; // skip duplicates
            try {
              const skillPath = join(skillsDir, dir.name, 'SKILL.md');
              const content = readFileSync(skillPath, 'utf-8');
              const descMatch = content.match(/description:\s*(.+)/i) || content.match(/^#+\s*(.+)/m);
              const description = descMatch ? descMatch[1].trim().replace(/^['"]|['"]$/g, '') : name;
              skills.push({ name, description });
              seen.add(name);
            } catch {
              // skip unreadable skill files
            }
          }
        } catch {
          // skip unreadable directories
        }
      }

      skills.sort((a, b) => a.name.localeCompare(b.name));
      return skills;
    } catch {
      return [];
    }
  }

  refresh(): ProjectSnapshot {
    this.cachedSnapshot = null;
    return this.load();
  }
}
