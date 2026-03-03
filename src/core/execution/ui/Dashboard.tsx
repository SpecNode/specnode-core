import React from 'react';
import { Box, Text, render } from 'ink';
import { TaskRow } from './TaskRow.js';
import { FailureLogs } from './FailureLogs.js';
import type { TaskStatus } from './TaskRow.js';

export interface DashboardTask {
  id: string;
  name: string;
  status: string;
  duration?: number;
  retryCount?: number;
}

export interface DashboardFailure {
  taskName: string;
  stderr: string;
  stdout: string;
  exitCode: number;
}

export interface DashboardProps {
  tasks: DashboardTask[];
  waveId: string;
  budget?: {
    current: number;
    limit: number;
  };
  failures: DashboardFailure[];
}

/**
 * Format a token count as a compact human-readable string (e.g., 12.3k).
 */
function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/**
 * Render an ASCII budget bar (20 chars wide).
 */
function BudgetBar({ current, limit }: { current: number; limit: number }) {
  const BAR_WIDTH = 20;
  const pct = limit > 0 ? Math.min(current / limit, 1) : 0;
  const filled = Math.round(pct * BAR_WIDTH);
  const empty = BAR_WIDTH - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  const percentStr = `${Math.round(pct * 100)}%`;
  const color = pct >= 0.9 ? 'red' : pct >= 0.7 ? 'yellow' : 'green';

  return (
    <Box gap={1}>
      <Text dimColor>Budget</Text>
      <Text color={color}>{bar}</Text>
      <Text color={color} bold>
        {percentStr}
      </Text>
      <Text dimColor>
        ({formatTokens(current)} / {formatTokens(limit)})
      </Text>
    </Box>
  );
}

/**
 * Dashboard is the top-level Ink component for the SpecNode execution UI.
 *
 * Purely presentational — no business logic. Driven by props from WaveOrchestrator
 * (implemented in 05-03) which updates props via state changes.
 *
 * Layout:
 *   1. Header: "SpecNode Execution - Wave {waveId}"
 *   2. Budget bar (if budget prop provided)
 *   3. Task grid: one TaskRow per task
 *   4. Failure logs: one FailureLogs block per failed task
 */
export function Dashboard({ tasks, waveId, budget, failures }: DashboardProps) {
  return (
    <Box flexDirection="column" paddingY={1}>
      {/* Header */}
      <Box marginBottom={1}>
        <Text bold>SpecNode Execution</Text>
        <Text> — Wave </Text>
        <Text bold color="cyan">
          {waveId}
        </Text>
      </Box>

      {/* Budget bar */}
      {budget && (
        <Box marginBottom={1}>
          <BudgetBar current={budget.current} limit={budget.limit} />
        </Box>
      )}

      {/* Task grid */}
      <Box flexDirection="column">
        {tasks.map(task => (
          <TaskRow
            key={task.id}
            name={task.name}
            status={task.status as TaskStatus}
            duration={task.duration}
            retryCount={task.retryCount}
          />
        ))}
      </Box>

      {/* Failure logs */}
      {failures.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          {failures.map((failure, idx) => (
            <FailureLogs
              key={`${failure.taskName}-${idx}`}
              taskName={failure.taskName}
              stderr={failure.stderr}
              stdout={failure.stdout}
              exitCode={failure.exitCode}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}

/**
 * Mount the Dashboard into the terminal.
 * Called by WaveOrchestrator to start the live execution UI.
 *
 * Usage:
 *   const { rerender, unmount } = renderDashboard(initialProps);
 *   rerender(<Dashboard {...updatedProps} />);
 *   unmount();
 */
export function renderDashboard(props: DashboardProps) {
  return render(<Dashboard {...props} />);
}
