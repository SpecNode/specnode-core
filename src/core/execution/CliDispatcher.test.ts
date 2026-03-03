/**
 * CliDispatcher — Unit + live integration tests.
 *
 * Unit tests run without CLI calls. Live tests (@live) call real
 * Gemini/Codex CLIs and only run when RUN_LIVE_TESTS=1.
 *
 * Run live tests: RUN_LIVE_TESTS=1 npx vitest run src/core/execution/CliDispatcher.test.ts
 */

import { describe, it, expect } from 'vitest';
import {
  CliDispatcher,
  MODEL_REGISTRY,
  findModel,
  modelsForProvider,
  modelsForTier,
} from './CliDispatcher.js';

// ---------------------------------------------------------------------------
// Unit tests — Model Registry
// ---------------------------------------------------------------------------

describe('Model Registry', () => {
  it('has 9 models across 2 providers', () => {
    expect(MODEL_REGISTRY).toHaveLength(9);
  });

  it('has 4 Gemini models', () => {
    const gemini = modelsForProvider('gemini');
    expect(gemini).toHaveLength(4);
    expect(gemini.map(m => m.id)).toEqual([
      'gemini-3-flash-preview',
      'gemini-3.1-pro-preview',
      'gemini-2.5-flash',
      'gemini-2.5-pro',
    ]);
  });

  it('has 5 Codex models', () => {
    const codex = modelsForProvider('codex');
    expect(codex).toHaveLength(5);
    expect(codex.map(m => m.id)).toEqual([
      'gpt-5.1-codex-mini',
      'gpt-5.1-codex-max',
      'gpt-5.2',
      'gpt-5.2-codex',
      'gpt-5.3-codex',
    ]);
  });

  it('finds model by ID', () => {
    const m = findModel('gpt-5.3-codex');
    expect(m).toBeDefined();
    expect(m!.provider).toBe('codex');
    expect(m!.tier).toBe('EXPENSIVE');
    expect(m!.label).toBe('GPT-5.3 Codex');
  });

  it('finds Gemini 3.1 Pro', () => {
    const m = findModel('gemini-3.1-pro-preview');
    expect(m).toBeDefined();
    expect(m!.provider).toBe('gemini');
    expect(m!.tier).toBe('EXPENSIVE');
  });

  it('returns undefined for unknown model', () => {
    expect(findModel('gpt-99')).toBeUndefined();
  });

  it('filters by suitability tier', () => {
    const cheap = modelsForTier('CHEAPEST');
    expect(cheap.map(m => m.id)).toContain('gemini-3-flash-preview');
    expect(cheap.map(m => m.id)).toContain('gpt-5.1-codex-mini');

    const moderate = modelsForTier('MODERATE');
    expect(moderate.map(m => m.id)).toContain('gpt-5.2-codex');
    expect(moderate.map(m => m.id)).toContain('gemini-2.5-pro');

    const expensive = modelsForTier('EXPENSIVE');
    expect(expensive.map(m => m.id)).toContain('gemini-3.1-pro-preview');
    expect(expensive.map(m => m.id)).toContain('gpt-5.3-codex');
  });
});

// ---------------------------------------------------------------------------
// Unit tests — Routing
// ---------------------------------------------------------------------------

describe('CliDispatcher — routing', () => {
  it('default routes map tiers correctly', () => {
    const d = new CliDispatcher();
    expect(d.routeFromSuitability('CHEAPEST')).toEqual({
      provider: 'gemini',
      model: 'gemini-3-flash-preview',
    });
    expect(d.routeFromSuitability('MODERATE')).toEqual({
      provider: 'codex',
      model: 'gpt-5.2-codex',
    });
    expect(d.routeFromSuitability('EXPENSIVE')).toEqual({
      provider: 'codex',
      model: 'gpt-5.3-codex',
    });
  });

  it('allows custom route overrides', () => {
    const d = new CliDispatcher({
      CHEAPEST: { provider: 'codex', model: 'gpt-5.1-codex-mini' },
      EXPENSIVE: { provider: 'gemini', model: 'gemini-3.1-pro-preview' },
    });
    expect(d.routeFromSuitability('CHEAPEST')).toEqual({
      provider: 'codex',
      model: 'gpt-5.1-codex-mini',
    });
    expect(d.routeFromSuitability('EXPENSIVE')).toEqual({
      provider: 'gemini',
      model: 'gemini-3.1-pro-preview',
    });
    // Unoverridden tier stays default
    expect(d.routeFromSuitability('MODERATE').model).toBe('gpt-5.2-codex');
  });

  it('returns error for unknown provider', async () => {
    const d = new CliDispatcher();
    const result = await d.dispatch({
      provider: 'unknown' as any,
      prompt: 'test',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Unknown provider');
  });
});

// ---------------------------------------------------------------------------
// Live integration tests — Gemini CLI
// ---------------------------------------------------------------------------

const live = describe.skipIf(!process.env.RUN_LIVE_TESTS);

live('CliDispatcher — @live Gemini', () => {
  const dispatcher = new CliDispatcher();

  it('dispatches to Gemini 3 Flash', async () => {
    const result = await dispatcher.dispatch({
      provider: 'gemini',
      prompt: 'What is 2+2? Reply with just the number.',
      model: 'gemini-3-flash-preview',
      timeoutMs: 60_000,
    });

    console.log('[Gemini 3 Flash] ok=%s, duration=%dms, model=%s, output=%s',
      result.ok, result.durationMs, result.model, result.output.slice(0, 200));

    expect(result.ok).toBe(true);
    expect(result.provider).toBe('gemini');
    expect(result.model).toBe('gemini-3-flash-preview');
    expect(result.output).toContain('4');
  }, 90_000);

  it('dispatches to Gemini 3.1 Pro', async () => {
    const result = await dispatcher.dispatch({
      provider: 'gemini',
      prompt: 'What is 3+3? Reply with just the number.',
      model: 'gemini-3.1-pro-preview',
      timeoutMs: 60_000,
    });

    console.log('[Gemini 3.1 Pro] ok=%s, duration=%dms, model=%s, output=%s',
      result.ok, result.durationMs, result.model, result.output.slice(0, 200));

    expect(result.ok).toBe(true);
    expect(result.provider).toBe('gemini');
    expect(result.model).toBe('gemini-3.1-pro-preview');
    expect(result.output).toContain('6');
  }, 90_000);

  it('passes context via stdin to Gemini', async () => {
    const context = `function add(a: number, b: number): number {
  return a - b; // BUG: should be a + b
}`;

    const result = await dispatcher.dispatch({
      provider: 'gemini',
      prompt: 'Find the bug in this code. Reply in one sentence.',
      context,
      model: 'gemini-3-flash-preview',
      timeoutMs: 60_000,
    });

    console.log('[Gemini+context] output=%s', result.output.slice(0, 300));

    expect(result.ok).toBe(true);
    expect(result.output.toLowerCase()).toMatch(/subtract|minus|\-|add|\+/);
  }, 90_000);
});

// ---------------------------------------------------------------------------
// Live integration tests — Codex CLI
// ---------------------------------------------------------------------------

live('CliDispatcher — @live Codex', () => {
  const dispatcher = new CliDispatcher();

  it('dispatches to Codex gpt-5.2-codex', async () => {
    const result = await dispatcher.dispatch({
      provider: 'codex',
      prompt: 'What is 2+2? Reply with just the number.',
      model: 'gpt-5.2-codex',
      timeoutMs: 120_000,
    });

    console.log('[Codex 5.2] ok=%s, duration=%dms, model=%s, output=%s',
      result.ok, result.durationMs, result.model, result.output.slice(0, 200));

    expect(result.ok).toBe(true);
    expect(result.provider).toBe('codex');
    expect(result.model).toBe('gpt-5.2-codex');
    expect(result.output).toContain('4');
  }, 180_000);

  it('dispatches to Codex gpt-5.3-codex', async () => {
    const result = await dispatcher.dispatch({
      provider: 'codex',
      prompt: 'What is 5+5? Reply with just the number.',
      model: 'gpt-5.3-codex',
      timeoutMs: 120_000,
    });

    console.log('[Codex 5.3] ok=%s, duration=%dms, model=%s, output=%s',
      result.ok, result.durationMs, result.model, result.output.slice(0, 200));

    expect(result.ok).toBe(true);
    expect(result.provider).toBe('codex');
    expect(result.model).toBe('gpt-5.3-codex');
    expect(result.output).toContain('10');
  }, 180_000);

  it('passes context to Codex via stdin', async () => {
    const context = `function multiply(a: number, b: number): number {
  return a / b; // BUG: should be a * b
}`;

    const result = await dispatcher.dispatch({
      provider: 'codex',
      prompt: 'Find the bug in this code. Reply in one sentence.',
      context,
      timeoutMs: 120_000,
    });

    console.log('[Codex+context] output=%s', result.output.slice(0, 300));

    expect(result.ok).toBe(true);
    expect(result.output.toLowerCase()).toMatch(/divid|multipli|\*|\//);
  }, 180_000);
});

// ---------------------------------------------------------------------------
// Live — dispatchBySuitability
// ---------------------------------------------------------------------------

live('CliDispatcher — @live suitability dispatch', () => {
  const dispatcher = new CliDispatcher();

  it('CHEAPEST routes to Gemini 3 Flash', async () => {
    const result = await dispatcher.dispatchBySuitability(
      'CHEAPEST',
      'Say exactly: "CHEAPEST_OK"',
      { timeoutMs: 60_000 },
    );

    console.log('[CHEAPEST] provider=%s, model=%s, output=%s',
      result.provider, result.model, result.output.slice(0, 100));

    expect(result.ok).toBe(true);
    expect(result.provider).toBe('gemini');
    expect(result.model).toBe('gemini-3-flash-preview');
  }, 90_000);

  it('MODERATE routes to Codex gpt-5.2-codex', async () => {
    const result = await dispatcher.dispatchBySuitability(
      'MODERATE',
      'Say exactly: "MODERATE_OK"',
      { timeoutMs: 120_000 },
    );

    console.log('[MODERATE] provider=%s, model=%s, output=%s',
      result.provider, result.model, result.output.slice(0, 100));

    expect(result.ok).toBe(true);
    expect(result.provider).toBe('codex');
    expect(result.model).toBe('gpt-5.2-codex');
  }, 180_000);

  it('EXPENSIVE routes to Codex gpt-5.3-codex', async () => {
    const result = await dispatcher.dispatchBySuitability(
      'EXPENSIVE',
      'Say exactly: "EXPENSIVE_OK"',
      { timeoutMs: 120_000 },
    );

    console.log('[EXPENSIVE] provider=%s, model=%s, output=%s',
      result.provider, result.model, result.output.slice(0, 100));

    expect(result.ok).toBe(true);
    expect(result.provider).toBe('codex');
    expect(result.model).toBe('gpt-5.3-codex');
  }, 180_000);
});
