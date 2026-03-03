/**
 * ContextCompressor — Post-wave summary generation with Zod-enforced output.
 *
 * After each execution wave completes, compresses the wave's NodeResult[]
 * into a structured summary stored in SQLite (source of truth) and optionally
 * embedded into VectorStore for semantic retrieval.
 *
 * Flow:
 *   1. LLMRouter.executeObject(1, prompt, WaveSummarySchema) for LLM summary
 *   2. On LLM failure → _fallbackSummary() from NodeResult[] data
 *   3. StateManager.insertWaveSummary() — ALWAYS (SQLite is source of truth)
 *   4. LLMRouter.embed(1, summary) + VectorStore.upsert() — best-effort
 *   5. On embed/upsert failure → stderr warning, continue
 */

import { z } from 'zod';
import { randomUUID } from 'crypto';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { StateManager } from '../StateManager.js';
import type { VectorStore } from '../memory/VectorStore.js';
import type { NodeResult } from './NodeExecutor.js';

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

export const WaveSummarySchema = z.object({
  summary: z.string().max(1600),
  files_changed: z.array(z.string()),
  decisions: z.array(z.string()),
  errors: z.array(z.string()),
  commands_run: z.array(z.string()),
});

export type WaveSummary = z.infer<typeof WaveSummarySchema>;

// ---------------------------------------------------------------------------
// Result interface
// ---------------------------------------------------------------------------

export interface CompressionResult {
  summaryId: string;
  summary: WaveSummary;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  usedFallback: boolean;
}

// ---------------------------------------------------------------------------
// ContextCompressor
// ---------------------------------------------------------------------------

export interface ContextCompressorOptions {
  llmRouter: LLMRouter;
  stateManager: StateManager;
  vectorStore: VectorStore;
}

export class ContextCompressor {
  private readonly llmRouter: LLMRouter;
  private readonly stateManager: StateManager;
  private readonly vectorStore: VectorStore;

  constructor(opts: ContextCompressorOptions) {
    this.llmRouter = opts.llmRouter;
    this.stateManager = opts.stateManager;
    this.vectorStore = opts.vectorStore;
  }

  /**
   * Summarizes a completed wave's results into a structured summary.
   *
   * @param phaseId       - The phase this wave belongs to.
   * @param waveIndex     - Zero-based wave index.
   * @param results       - NodeResult[] from the wave:complete event payload.
   * @param dagNodeInfo   - Map of nodeId -> { name, command?, abstract? } from DagNode[].
   * @returns             CompressionResult with summary and token metrics.
   */
  async summarize(
    phaseId: string,
    waveIndex: number,
    results: NodeResult[],
    dagNodeInfo: Map<string, { name: string; command?: string; abstract?: string }>
  ): Promise<CompressionResult> {
    const summaryId = randomUUID();
    const start = performance.now();
    let summary: WaveSummary;
    let inputTokens = 0;
    let outputTokens = 0;
    let usedFallback = false;

    // 1. Attempt LLM-based summarization
    try {
      const prompt = this._buildPrompt(waveIndex, results, dagNodeInfo);
      const response = await this.llmRouter.executeObject(1, prompt, WaveSummarySchema, {
        temperature: 0.1,
        maxOutputTokens: 400,
        estimatedInputTokens: Math.ceil(prompt.length / 4),
      });
      summary = response.object;
      inputTokens = response.usage?.promptTokens ?? 0;
      outputTokens = response.usage?.completionTokens ?? 0;
    } catch {
      // 2. Fallback: extract summary from NodeResult[] data
      summary = this._fallbackSummary(waveIndex, results, dagNodeInfo);
      usedFallback = true;
    }

    const durationMs = Math.round(performance.now() - start);

    // 3. ALWAYS write to SQLite (source of truth)
    this.stateManager.insertWaveSummary({
      id: summaryId,
      phaseId,
      waveIndex,
      summaryText: summary.summary,
      filesChanged: summary.files_changed,
      decisions: summary.decisions,
      errors: summary.errors,
      commandsRun: summary.commands_run,
    });

    // 4. Best-effort: embed + upsert into VectorStore
    try {
      const embResult = await this.llmRouter.embed(1, summary.summary);
      await this.vectorStore.upsert({
        id: summaryId,
        vector: embResult.embedding,
        text: summary.summary,
        phaseId,
        waveIndex,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      // 5. Non-fatal — SQLite row already written
      process.stderr.write(
        `[ContextCompressor] Embedding/upsert failed: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }

    return {
      summaryId,
      summary,
      inputTokens,
      outputTokens,
      durationMs,
      usedFallback,
    };
  }

  /**
   * Builds the LLM prompt for wave summarization.
   */
  private _buildPrompt(
    waveIndex: number,
    results: NodeResult[],
    dagNodeInfo: Map<string, { name: string; command?: string; abstract?: string }>
  ): string {
    const nodeLines = results.map(r => {
      const name = dagNodeInfo.get(r.nodeId)?.name ?? r.nodeId;
      const status = r.status;
      const errorLine = r.error ? ` | Error: ${r.error.slice(0, 500)}` : '';
      return `- ${name} (${status}, ${r.durationMs}ms)${errorLine}`;
    });

    return [
      `Summarize the execution results for Wave ${waveIndex}:`,
      '',
      'Node Results:',
      ...nodeLines,
      '',
      'Produce a concise summary including:',
      '- What was accomplished in this wave',
      '- Any files that were likely changed (based on node names)',
      '- Key decisions or configuration changes',
      '- Any errors encountered',
      '- Commands that were run',
    ].join('\n');
  }

  /**
   * Fallback summary when LLM is unavailable or fails.
   * Extracts information directly from NodeResult[] data.
   */
  _fallbackSummary(
    waveIndex: number,
    results: NodeResult[],
    dagNodeInfo: Map<string, { name: string; command?: string; abstract?: string }>
  ): WaveSummary {
    const succeeded = results.filter(r => r.status === 'SUCCESS').length;
    const failed = results.filter(r => r.status === 'FAILED').length;

    // Extract file paths from node names (those containing '/' or '.')
    const filesChanged: string[] = [];
    for (const r of results) {
      const name = dagNodeInfo.get(r.nodeId)?.name ?? r.nodeId;
      if (name.includes('/') || name.includes('.')) {
        filesChanged.push(name);
      }
    }

    // Extract errors from failed nodes
    const errors: string[] = [];
    for (const r of results) {
      if (r.error) {
        errors.push(r.error.slice(0, 500));
      }
    }

    // Extract command/decision hints from dagNodeInfo map
    const commandsRun: string[] = [];
    const decisions: string[] = [];
    for (const r of results) {
      const info = dagNodeInfo.get(r.nodeId);
      if (info?.command && info.command.trim().length > 0) {
        commandsRun.push(info.command.trim());
      }
      if (info?.abstract && info.abstract.trim().length > 0) {
        decisions.push(info.abstract.trim());
      }
    }

    return {
      summary: `Wave ${waveIndex}: ${succeeded} completed, ${failed} failed.`,
      files_changed: filesChanged,
      decisions: Array.from(new Set(decisions)),
      errors,
      commands_run: Array.from(new Set(commandsRun)),
    };
  }
}
