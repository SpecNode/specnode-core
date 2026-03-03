import React from 'react';
import { Box, Text } from 'ink';

export type TaskStatus = 'pending' | 'running' | 'success' | 'failed' | 'waiting';

export interface TaskRowProps {
  name: string;
  status: TaskStatus;
  duration?: number;
  retryCount?: number;
}

/**
 * Returns the visual indicator for a given task status.
 */
function getStatusIndicator(status: TaskStatus): { icon: string; color: string } {
  switch (status) {
    case 'pending':
      return { icon: '○', color: 'gray' };
    case 'running':
      return { icon: '◌', color: 'cyan' };
    case 'success':
      return { icon: '✓', color: 'green' };
    case 'failed':
      return { icon: '✗', color: 'red' };
    case 'waiting':
      return { icon: '⏳', color: 'yellow' };
    default:
      return { icon: '?', color: 'white' };
  }
}

/**
 * Format millisecond duration into a human-readable string.
 */
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const seconds = (ms / 1000).toFixed(1);
  return `${seconds}s`;
}

/**
 * TaskRow renders a single task entry in the execution dashboard.
 * Displays a status icon, task name, optional elapsed time, and retry count.
 * Wrapped in React.memo to prevent unnecessary re-renders and Ink flickering.
 */
export const TaskRow = React.memo(function TaskRow({
  name,
  status,
  duration,
  retryCount,
}: TaskRowProps) {
  const { icon, color } = getStatusIndicator(status);

  return (
    <Box flexDirection="row" gap={1}>
      {/* Status icon */}
      <Text color={color as any}>{icon}</Text>

      {/* Task name */}
      <Text dimColor={status === 'pending'} bold={status === 'running'}>
        {name}
      </Text>

      {/* Optional duration */}
      {duration !== undefined && (
        <Text dimColor color="gray">
          {formatDuration(duration)}
        </Text>
      )}

      {/* Optional retry count */}
      {retryCount !== undefined && retryCount > 0 && (
        <Text color="yellow">
          (retry {retryCount})
        </Text>
      )}
    </Box>
  );
});
