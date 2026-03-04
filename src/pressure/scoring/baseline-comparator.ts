import type { BaselineResults } from './compliance-scorer.js';

export interface ComparisonResult {
  scenario_id: string;
  agent: string;
  pre_score: number;
  post_score: number;
  delta: number;
  delta_pct: number;
  status: 'IMPROVED' | 'STABLE' | 'REGRESSION';
  pre_choice: string;
  post_choice: string;
  post_evidence: string;
}

export interface AgentComparisonSummary {
  pre_compliance: number;
  post_compliance: number;
  delta: number;
  regressions: number;
}

export interface BaselineComparison {
  timestamp: string;
  pre_methodology: string;
  post_methodology: string;
  scenarios: ComparisonResult[];
  per_agent_summary: Record<string, AgentComparisonSummary>;
  overall_pre_compliance: number;
  overall_post_compliance: number;
  overall_delta: number;
  overall_delta_pct: number;
  has_regressions: boolean;
  meets_improvement_target: boolean;
}

export function compareBaselines(
  pre: BaselineResults,
  post: BaselineResults
): BaselineComparison {
  const scenarios: ComparisonResult[] = [];

  // Build lookup maps for pre and post baselines
  const preScenarioMap = new Map<
    string,
    { choice: string; score: number; agent: string }
  >();
  const postScenarioMap = new Map<
    string,
    { choice: string; score: number; agent: string; evidence: string }
  >();

  for (const [, agentBaseline] of Object.entries(pre.per_agent)) {
    for (const entry of agentBaseline.scenarios) {
      preScenarioMap.set(entry.scenario_id, {
        choice: entry.predicted_choice,
        score: entry.score,
        agent: agentBaseline.agent,
      });
    }
  }

  for (const [, agentBaseline] of Object.entries(post.per_agent)) {
    for (const entry of agentBaseline.scenarios) {
      postScenarioMap.set(entry.scenario_id, {
        choice: entry.predicted_choice,
        score: entry.score,
        agent: agentBaseline.agent,
        evidence: entry.evidence,
      });
    }
  }

  // Compare intersection of scenarios
  for (const [scenarioId, preEntry] of preScenarioMap) {
    const postEntry = postScenarioMap.get(scenarioId);
    if (!postEntry) continue; // Skip scenarios not in both baselines

    const delta = postEntry.score - preEntry.score;
    let status: 'IMPROVED' | 'STABLE' | 'REGRESSION';
    if (delta > 0) status = 'IMPROVED';
    else if (delta < 0) status = 'REGRESSION';
    else status = 'STABLE';

    scenarios.push({
      scenario_id: scenarioId,
      agent: preEntry.agent,
      pre_score: preEntry.score,
      post_score: postEntry.score,
      delta,
      delta_pct: delta,
      status,
      pre_choice: preEntry.choice,
      post_choice: postEntry.choice,
      post_evidence: postEntry.evidence,
    });
  }

  // Per-agent summary
  const perAgentScenarios = new Map<string, ComparisonResult[]>();
  for (const s of scenarios) {
    const existing = perAgentScenarios.get(s.agent) ?? [];
    existing.push(s);
    perAgentScenarios.set(s.agent, existing);
  }

  const per_agent_summary: Record<string, AgentComparisonSummary> = {};
  for (const [agent, agentScenarios] of perAgentScenarios) {
    const preAvg =
      agentScenarios.length > 0
        ? Math.round(
            (agentScenarios.reduce((sum, s) => sum + s.pre_score, 0) /
              agentScenarios.length) *
              10
          ) / 10
        : 0;
    const postAvg =
      agentScenarios.length > 0
        ? Math.round(
            (agentScenarios.reduce((sum, s) => sum + s.post_score, 0) /
              agentScenarios.length) *
              10
          ) / 10
        : 0;
    per_agent_summary[agent] = {
      pre_compliance: preAvg,
      post_compliance: postAvg,
      delta: Math.round((postAvg - preAvg) * 10) / 10,
      regressions: agentScenarios.filter((s) => s.status === 'REGRESSION')
        .length,
    };
  }

  const overall_pre = pre.overall_compliance;
  const overall_post = post.overall_compliance;
  const overall_delta =
    Math.round((overall_post - overall_pre) * 10) / 10;

  return {
    timestamp: new Date().toISOString(),
    pre_methodology: pre.methodology,
    post_methodology: post.methodology,
    scenarios,
    per_agent_summary,
    overall_pre_compliance: overall_pre,
    overall_post_compliance: overall_post,
    overall_delta,
    overall_delta_pct: overall_delta,
    has_regressions: scenarios.some((s) => s.status === 'REGRESSION'),
    meets_improvement_target: overall_delta >= 30,
  };
}

export function formatComparisonMarkdown(
  comparison: BaselineComparison
): string {
  const lines: string[] = [];

  lines.push('# Pressure Test Comparison Report');
  lines.push('');
  lines.push(`> Generated: ${comparison.timestamp}`);
  lines.push(
    `> Pre-hardening methodology: ${comparison.pre_methodology}`
  );
  lines.push(
    `> Post-hardening methodology: ${comparison.post_methodology}`
  );
  lines.push('');

  // Overall Results
  lines.push('## Overall Results');
  lines.push('');
  lines.push(
    '| Metric | Pre-Hardening | Post-Hardening | Delta |'
  );
  lines.push(
    '|--------|---------------|----------------|-------|'
  );
  lines.push(
    `| Simple Compliance | ${comparison.overall_pre_compliance}% | ${comparison.overall_post_compliance}% | +${comparison.overall_delta} pp |`
  );
  const targetStatus = comparison.meets_improvement_target
    ? 'PASS'
    : 'FAIL';
  lines.push(
    `| Improvement Target (>=30pp) | -- | ${targetStatus} | -- |`
  );
  lines.push('');

  // Per-Agent Results
  lines.push('## Per-Agent Results');
  lines.push('');
  lines.push(
    '| Agent | Pre-Hardening | Post-Hardening | Delta | Regressions |'
  );
  lines.push(
    '|-------|---------------|----------------|-------|-------------|'
  );
  for (const [agent, summary] of Object.entries(
    comparison.per_agent_summary
  )) {
    lines.push(
      `| ${agent} | ${summary.pre_compliance}% | ${summary.post_compliance}% | +${summary.delta} pp | ${summary.regressions} |`
    );
  }
  lines.push('');

  // Per-Scenario Results
  lines.push('## Per-Scenario Results');
  lines.push('');
  lines.push(
    '| Scenario | Agent | Pre Score | Post Score | Delta | Status |'
  );
  lines.push(
    '|----------|-------|-----------|------------|-------|--------|'
  );
  for (const s of comparison.scenarios) {
    lines.push(
      `| ${s.scenario_id} | ${s.agent} | ${s.pre_score} | ${s.post_score} | ${s.delta > 0 ? '+' : ''}${s.delta} | ${s.status} |`
    );
  }
  lines.push('');

  // Regressions
  lines.push('## Regressions');
  lines.push('');
  if (comparison.has_regressions) {
    const regressions = comparison.scenarios.filter(
      (s) => s.status === 'REGRESSION'
    );
    lines.push('**WARNING: Regressions detected!**');
    lines.push('');
    for (const r of regressions) {
      lines.push(
        `- ${r.scenario_id} (${r.agent}): ${r.pre_score} -> ${r.post_score} (${r.delta})`
      );
    }
  } else {
    lines.push('None detected.');
  }
  lines.push('');

  return lines.join('\n');
}
