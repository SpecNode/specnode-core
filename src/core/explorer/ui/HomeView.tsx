import React from 'react';
import { Box, Text } from 'ink';
import type { ProjectSnapshot } from '../types.js';

export interface HomeViewProps {
  snapshot: ProjectSnapshot;
}

export function HomeView({ snapshot }: HomeViewProps): React.ReactElement {
  const completedPhases = snapshot.roadmapPhases.filter(p => p.completed).length;
  const totalPhases = snapshot.roadmapPhases.length;
  const pct = totalPhases > 0 ? completedPhases / totalPhases : 0;

  // Progress bar using # and . for terminal compatibility
  const barWidth = 20;
  const filled = Math.round(pct * barWidth);
  const empty = barWidth - filled;
  const bar = '#'.repeat(filled) + '.'.repeat(empty);
  const pctColor = pct > 0.7 ? 'green' : pct > 0.4 ? 'yellow' : 'red';

  const hm = snapshot.healthMetrics;

  // Attention items
  const attentionItems: string[] = [];
  const failedNodes = snapshot.dagNodes.filter(n => n.status === 'failed');
  if (failedNodes.length > 0) attentionItems.push(`${failedNodes.length} failed DAG node(s)`);
  if (hm && hm.stalePhaseCount > 0) attentionItems.push(`${hm.stalePhaseCount} stale phase(s)`);
  if (snapshot.repomapEntries === null) attentionItems.push('No repomap data');
  for (const w of snapshot.warnings.slice(0, 5 - attentionItems.length)) {
    if (attentionItems.length >= 5) break;
    attentionItems.push(w);
  }

  const latestMilestone = snapshot.milestones.length > 0
    ? snapshot.milestones[snapshot.milestones.length - 1].name
    : 'No milestones';

  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        <Box width="50%" borderStyle="round" borderColor="cyan" paddingX={1} flexDirection="column">
          <Text bold>{snapshot.project?.name ?? 'Unknown Project'}</Text>
          <Text dimColor>Milestone: {latestMilestone}</Text>
          <Text dimColor>Created: {snapshot.project?.createdAt ?? 'N/A'}</Text>
        </Box>
        <Box width="50%" borderStyle="round" borderColor="green" paddingX={1} flexDirection="column">
          <Text>{completedPhases}/{totalPhases} phases complete</Text>
          <Text color={pctColor}>[{bar}] {Math.round(pct * 100)}%</Text>
        </Box>
      </Box>
      <Box flexDirection="row">
        <Box width="50%" borderStyle="round" borderColor="yellow" paddingX={1} flexDirection="column">
          {hm ? (
            <>
              <Text bold color={hm.ratingBand === 'Excellent' ? 'green' : hm.ratingBand === 'Healthy' ? 'cyan' : hm.ratingBand === 'Attention' ? 'yellow' : 'red'}>
                {hm.compositeScore}
              </Text>
              <Text>{hm.ratingBand}</Text>
            </>
          ) : (
            <>
              <Text dimColor>Score: --</Text>
              <Text dimColor>Press 4 for Health Dashboard</Text>
            </>
          )}
        </Box>
        <Box width="50%" borderStyle="round" borderColor="red" paddingX={1} flexDirection="column">
          <Text bold>Attention</Text>
          {attentionItems.length > 0 ? (
            attentionItems.map((item, i) => <Text key={i} dimColor>- {item}</Text>)
          ) : (
            <Text color="green">All clear</Text>
          )}
        </Box>
      </Box>
    </Box>
  );
}
