/**
 * Debugger — LLM-powered code repair service.
 *
 * Sends validation error context to the LLM with a "Repair" system prompt
 * and returns the corrected file content. Routes to Tier 2 (cheap cloud) by
 * default — repairs are focused tasks that don't need premium models.
 *
 * Key design decisions (from CONTEXT.md):
 * - Includes "Previously Attempted (Do Not Repeat)" section in the prompt when
 *   history is present — prevents the LLM from repeating failed approaches.
 * - Does NOT run validation itself — that is NodeExecutor's responsibility.
 * - Reads and writes file content directly (full file, not a diff).
 */

import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { BudgetTracker } from './BudgetTracker.js';
import type { PreviousAttempt } from './RetryManager.js';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

/**
 * Full context provided to the Debugger for a failed node.
 * Contains everything the LLM needs to understand and fix the error.
 */
export interface DebugContext {
  /** The node ID being debugged. */
  nodeId: string;
  /** Human-readable description of what this task was supposed to do. */
  taskDescription: string;
  /** Technical rationale for what this node should accomplish. */
  abstract?: string;
  /** The file path being repaired. */
  filePath: string;
  /** Current content of the file (what was written before validation failed). */
  sourceCode: string;
  /** The CLI command that was run for validation (e.g. "npx tsc --noEmit"). */
  validationCommand: string;
  /** Error output from the validation command. */
  stderr: string;
  /** Standard output from the validation command. */
  stdout: string;
  /** Previous failed attempts from RetryManager — injected to prevent hallucination loops. */
  previousAttempts: PreviousAttempt[];
}

/**
 * The result of a Debugger repair attempt.
 */
export interface DebugResult {
  /** The corrected file content (full file, not a diff). */
  fixedCode: string;
  /** Brief explanation of what was changed and why. */
  explanation: string;
  /** LLM's self-assessed confidence in the fix. */
  confidence: 'high' | 'medium' | 'low';
}

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

const REPAIR_SYSTEM_PROMPT = `You are a code repair agent. Your job is to fix a validation error in a source file.

RULES:
1. Return ONLY the corrected file content — no markdown, no code fences, no explanation in the file itself.
2. After the file content, append a JSON block on the last line with this exact format:
   {"explanation":"<brief description of the fix>","confidence":"high"|"medium"|"low"}
3. Fix ONLY the specific error shown. Do not refactor or add unrelated changes.
4. If previous attempts are shown, do NOT repeat any of the approaches that already failed.`;

// ---------------------------------------------------------------------------
// Debugger
// ---------------------------------------------------------------------------

/**
 * Debugger generates a code fix by sending the error context to the LLM
 * (Tier 2 by default) with a structured repair prompt.
 *
 * Usage:
 *   const debugger = new Debugger(llmRouter);
 *   const result = await debugger.generateFix(context);
 *   await fs.writeFile(context.filePath, result.fixedCode, 'utf-8');
 */
export class Debugger {
  private readonly router: LLMRouter;
  private readonly budgetTracker?: BudgetTracker;
  private readonly runId?: string;

  constructor(router: LLMRouter, budgetTracker?: BudgetTracker, runId?: string) {
    this.router = router;
    this.budgetTracker = budgetTracker;
    this.runId = runId;
  }

  /**
   * Sends the error context to the LLM and returns the suggested fix.
   *
   * Prompt structure:
   * - Task description
   * - File path + current source code
   * - Validation command + stderr + stdout
   * - "Previously Attempted" section if previousAttempts.length > 0
   *
   * Routes to Tier 2 (cheap cloud, gpt-4o-mini by default) — repairs are
   * focused single-file tasks that don't require premium Tier 3 models.
   */
  async generateFix(context: DebugContext): Promise<DebugResult> {
    const prompt = this._buildPrompt(context);

    const response = await this.router.execute(2, prompt, {
      systemPrompt: REPAIR_SYSTEM_PROMPT,
      maxOutputTokens: 4096,
      temperature: 0.2, // Low temperature for deterministic repairs
      estimatedInputTokens: Math.ceil(prompt.length / 4), // rough char-to-token estimate
    });

    if (this.budgetTracker && this.runId && response.usage) {
      this.budgetTracker.addUsage(
        response.provider,
        response.model,
        response.usage.promptTokens,
        response.usage.completionTokens,
        this.runId,
        context.nodeId,
      );
    }

    return this._parseResponse(response.text);
  }

  /**
   * Builds the repair prompt from the debug context.
   */
  private _buildPrompt(context: DebugContext): string {
    const lines: string[] = [];

    lines.push(`## Task`);
    lines.push(context.taskDescription);
    lines.push('');

    if (context.abstract) {
      lines.push('## Intent (Rationale)');
      lines.push(context.abstract);
      lines.push('');
    }

    lines.push(`## File to Fix`);
    lines.push(`Path: ${context.filePath}`);
    lines.push('');
    lines.push('Current content:');
    lines.push('```');
    lines.push(context.sourceCode);
    lines.push('```');
    lines.push('');

    lines.push(`## Validation Failure`);
    lines.push(`Command: ${context.validationCommand}`);
    lines.push('');

    if (context.stderr.trim()) {
      lines.push('stderr:');
      lines.push('```');
      lines.push(context.stderr.trim());
      lines.push('```');
    }

    if (context.stdout.trim()) {
      lines.push('stdout:');
      lines.push('```');
      lines.push(context.stdout.trim());
      lines.push('```');
    }

    // Inject previous attempt history to prevent repeated hallucination
    if (context.previousAttempts.length > 0) {
      lines.push('');
      lines.push('## Previously Attempted (Do Not Repeat)');
      lines.push('The following approaches were already tried and FAILED. Do NOT use them again:');
      lines.push('');

      for (let i = 0; i < context.previousAttempts.length; i++) {
        const attempt = context.previousAttempts[i];
        lines.push(`### Attempt ${i + 1} (failed at ${new Date(attempt.timestamp).toISOString()})`);
        lines.push('');
        lines.push('Code attempted:');
        lines.push('```');
        lines.push(attempt.code);
        lines.push('```');
        lines.push('');
        lines.push('Error received:');
        lines.push('```');
        lines.push(attempt.error);
        lines.push('```');
        lines.push('');
        lines.push(`Fix applied: ${attempt.fixApplied}`);
        lines.push('');
      }
    }

    lines.push('## Required Output');
    lines.push('Return the corrected file content, then on the LAST line return a JSON object:');
    lines.push('{"explanation":"<what you changed>","confidence":"high"|"medium"|"low"}');

    return lines.join('\n');
  }

  /**
   * Parses the LLM response to extract fixedCode, explanation, and confidence.
   *
   * Expected format:
   *   <corrected file content>
   *   {"explanation":"...","confidence":"high|medium|low"}
   */
  private _parseResponse(rawText: string): DebugResult {
    const text = rawText.trim();

    // Try to extract trailing JSON metadata line
    const lastNewlineIdx = text.lastIndexOf('\n');
    if (lastNewlineIdx !== -1) {
      const lastLine = text.slice(lastNewlineIdx + 1).trim();
      try {
        const meta = JSON.parse(lastLine) as {
          explanation?: string;
          confidence?: string;
        };

        if (typeof meta.explanation === 'string') {
          const fixedCode = text.slice(0, lastNewlineIdx).trim();
          const confidence = this._parseConfidence(meta.confidence);
          return {
            fixedCode: this._stripCodeFences(fixedCode),
            explanation: meta.explanation,
            confidence,
          };
        }
      } catch {
        // JSON parse failed — fall through to plain extraction
      }
    }

    // Fallback: strip code fences and use the entire text as the fix
    return {
      fixedCode: this._stripCodeFences(text),
      explanation: 'Fix applied (no metadata returned by LLM).',
      confidence: 'low',
    };
  }

  /**
   * Strips markdown code fences from the fixed code if present.
   */
  private _stripCodeFences(text: string): string {
    const fenceMatch = text.match(/^```(?:\w+)?\s*([\s\S]*?)```\s*$/);
    if (fenceMatch) {
      return fenceMatch[1].trim();
    }
    return text;
  }

  /**
   * Normalises the confidence value returned by the LLM.
   */
  private _parseConfidence(value: string | undefined): DebugResult['confidence'] {
    if (value === 'high' || value === 'medium' || value === 'low') {
      return value;
    }
    return 'low';
  }
}
