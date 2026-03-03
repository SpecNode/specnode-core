import React, { useMemo } from 'react';
import { Box, Text } from 'ink';
import type { ProjectSnapshot } from '../types.js';
import { HealthCalculator } from '../HealthCalculator.js';

export interface HealthViewProps {
  snapshot: ProjectSnapshot;
}

export function HealthView({ snapshot }: HealthViewProps): React.ReactElement {
  const metrics = useMemo(
    () => snapshot.healthMetrics ?? HealthCalculator.compute(snapshot.phases, snapshot.roadmapPhases, snapshot.dagNodes, null),
    [snapshot]
  );

  const bandColor = metrics.ratingBand === 'Excellent' ? 'green'
    : metrics.ratingBand === 'Healthy' ? 'cyan'
    : metrics.ratingBand === 'Attention' ? 'yellow'
    : 'red';

  const renderBar = (label: string, value: number, isRate: boolean = true) => {
    const barWidth = 20;
    const pct = isRate ? Math.min(value, 1) : 0;
    const filled = Math.round(pct * barWidth);
    const empty = barWidth - filled;
    const bar = '#'.repeat(filled) + '.'.repeat(empty);
    const color = value >= 0.7 ? 'green' : value >= 0.5 ? 'yellow' : 'red';
    const display = isRate ? `${Math.round(value * 100)}%` : `${value} stale`;

    return (
      <Box flexDirection="row" key={label}>
        <Text>{label.padEnd(25)}</Text>
        <Text color={color}>{bar} </Text>
        <Text color={color}>{display}</Text>
      </Box>
    );
  };

  const staleColor = metrics.stalePhaseCount === 0 ? 'green' : metrics.stalePhaseCount <= 2 ? 'yellow' : 'red';
  const staleBarValue = Math.max(0, 1 - metrics.stalePhaseCount * 0.2);
  const staleBarWidth = 20;
  const staleFilled = Math.round(staleBarValue * staleBarWidth);
  const staleEmpty = staleBarWidth - staleFilled;
  const staleBar = '#'.repeat(staleFilled) + '.'.repeat(staleEmpty);

  return (
    <Box flexDirection="column">
      <Box borderStyle="double" justifyContent="center" paddingX={2} marginBottom={1}>
        <Box flexDirection="column" alignItems="center">
          <Text bold color={bandColor}>{metrics.compositeScore}</Text>
          <Text color={bandColor}>{metrics.ratingBand}</Text>
        </Box>
      </Box>

      <Box flexDirection="column" marginBottom={1}>
        {renderBar('Phase Completion', metrics.phaseCompletionRate)}
        {renderBar('DAG Success Rate', metrics.dagSuccessRate)}
        {renderBar('Test Coverage', metrics.testCoverageRate)}
        <Box flexDirection="row">
          <Text>{'Stale Phases'.padEnd(25)}</Text>
          <Text color={staleColor}>{staleBar} </Text>
          <Text color={staleColor}>{metrics.stalePhaseCount} stale</Text>
        </Box>
        {renderBar('Budget Health', metrics.budgetHealth)}
      </Box>

      <Box flexDirection="column">
        <Text dimColor>Phase Completion: % of roadmap phases marked complete</Text>
        <Text dimColor>DAG Success Rate: % of DAG nodes with status 'success'</Text>
        <Text dimColor>Test Coverage: ratio of test files to source files</Text>
        <Text dimColor>Stale Phases: phases with met deps but not started</Text>
        <Text dimColor>Budget Health: token budget utilization (Phase 21)</Text>
      </Box>
    </Box>
  );
}
