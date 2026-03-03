import React from 'react';
import { Box, Text } from 'ink';

export interface FailureLogsProps {
  taskName: string;
  stderr: string;
  stdout: string;
  exitCode: number;
}

/**
 * Truncate output to the last N lines to prevent terminal overflow.
 */
function truncateLines(text: string, maxLines: number): string {
  if (!text) return '';
  const lines = text.split('\n');
  if (lines.length <= maxLines) return text;
  return lines.slice(-maxLines).join('\n');
}

/**
 * FailureLogs renders the captured output of a failed task.
 * Shows a red-bordered box with stderr (red-tinted) and stdout (dim),
 * both truncated to the last 50 lines to prevent terminal overflow.
 * Output is only shown when the BufferedStream content is non-empty.
 */
export function FailureLogs({ taskName, stderr, stdout, exitCode }: FailureLogsProps) {
  const truncatedStderr = truncateLines(stderr, 50);
  const truncatedStdout = truncateLines(stdout, 50);

  const hasStderr = truncatedStderr.trim().length > 0;
  const hasStdout = truncatedStdout.trim().length > 0;

  if (!hasStderr && !hasStdout) return null;

  return (
    <Box
      flexDirection="column"
      borderStyle="single"
      borderColor="red"
      paddingX={1}
      marginTop={1}
    >
      {/* Header */}
      <Box marginBottom={1}>
        <Text bold color="red">
          FAILED: {taskName}
        </Text>
        <Text color="red"> (exit code: {exitCode})</Text>
      </Box>

      {/* stderr section */}
      {hasStderr && (
        <Box flexDirection="column" marginBottom={hasStdout ? 1 : 0}>
          <Text bold color="red" dimColor>
            stderr:
          </Text>
          <Text color="red" dimColor>
            {truncatedStderr}
          </Text>
        </Box>
      )}

      {/* stdout section */}
      {hasStdout && (
        <Box flexDirection="column">
          <Text bold dimColor>
            stdout:
          </Text>
          <Text dimColor>{truncatedStdout}</Text>
        </Box>
      )}
    </Box>
  );
}
