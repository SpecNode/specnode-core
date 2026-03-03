import React from 'react';
import { Box, Text, Static, render } from 'ink';
import type { CritiqueIssue, PeerReviewResult, ReviewIteration } from '../review/types.js';

export interface ReviewDashboardProps {
  currentRound: number;
  maxRounds: number;
  currentScore: number | null;
  completedIterations: ReviewIteration[];
  latestIssues: CritiqueIssue[];
  budget?: { spent: number; limit: number };
  status: string;
  termination?: PeerReviewResult['termination'];
}

function ScoreBar({ score }: { score: number }) {
  const width = 20;
  const filled = Math.round(score * width);
  const empty = width - filled;
  const bar = '#'.repeat(filled) + '-'.repeat(empty);
  const pct = `${Math.round(score * 100)}%`;
  const color = score >= 0.95 ? 'green' : score >= 0.8 ? 'yellow' : 'red';

  return (
    <Box gap={1}>
      <Text dimColor>Score</Text>
      <Text color={color}>{bar}</Text>
      <Text color={color} bold>{pct}</Text>
    </Box>
  );
}

function issueColor(type: CritiqueIssue['issue_type']): string {
  switch (type) {
    case 'ADR':
      return 'red';
    case 'LOGIC':
      return 'yellow';
    case 'EFFICIENCY':
      return 'cyan';
  }
}

export function ReviewDashboard(props: ReviewDashboardProps) {
  const {
    currentRound,
    maxRounds,
    currentScore,
    completedIterations,
    latestIssues,
    budget,
    status,
    termination,
  } = props;

  const displayIssues = latestIssues.slice(0, 8);

  return (
    <Box flexDirection="column" paddingY={1}>
      <Box marginBottom={1}>
        <Text bold>Peer Review</Text>
        <Text> - Round </Text>
        <Text bold color="cyan">{currentRound}</Text>
        <Text>/{maxRounds}</Text>
        {termination ? (
          <>
            <Text> - </Text>
            <Text color={termination === 'success' ? 'green' : 'yellow'} bold>
              {termination.toUpperCase()}
            </Text>
          </>
        ) : null}
      </Box>

      {currentScore !== null ? (
        <Box marginBottom={1}>
          <ScoreBar score={currentScore} />
        </Box>
      ) : null}

      {budget ? (
        <Box marginBottom={1}>
          <Text dimColor>Budget </Text>
          <Text>${budget.spent.toFixed(4)}</Text>
          <Text dimColor> / </Text>
          <Text>${budget.limit.toFixed(2)}</Text>
        </Box>
      ) : null}

      <Box marginBottom={1}>
        <Text dimColor>{status}</Text>
      </Box>

      <Static items={completedIterations}>
        {(iter) => (
          <Box key={`round-${iter.round}`}>
            <Text dimColor>
              Round {iter.round}: score={iter.score.toFixed(3)}, issues={iter.critique.issues.length}, cost=${iter.costUsd.toFixed(4)}
            </Text>
          </Box>
        )}
      </Static>

      {displayIssues.length > 0 ? (
        <Box flexDirection="column" marginTop={1}>
          <Text bold dimColor>Latest Issues ({latestIssues.length} total):</Text>
          {displayIssues.map((issue, idx) => (
            <Box key={`issue-${idx}`}>
              <Text color={issueColor(issue.issue_type)}>[{issue.issue_type}]</Text>
              <Text> {issue.node_id}: {issue.message}</Text>
            </Box>
          ))}
          {latestIssues.length > 8 ? (
            <Text dimColor>  ...and {latestIssues.length - 8} more</Text>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
}

export function renderReviewDashboard(props: ReviewDashboardProps) {
  return render(<ReviewDashboard {...props} />);
}
