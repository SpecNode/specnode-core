import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';

export interface RollbackGateProps {
  waveId: string;
  failedTask: string;
  onDecision: (rollback: boolean) => void;
}

/**
 * RollbackGate renders a critical failure confirmation prompt.
 * Asks the user whether to restore the repository to the previous stable state
 * (git rollback) or keep the current (potentially partial) state.
 *
 * WARNING: Rollback performs aggressive cleanup — untracked files WILL be deleted.
 * This matches the CONTEXT.md aggressive cleanup decision for safety.
 *
 * Suspends wave execution until the user makes a Y/n decision.
 * Calls onDecision(true) for rollback, onDecision(false) to keep current state.
 */
export function RollbackGate({ waveId, failedTask, onDecision }: RollbackGateProps) {
  const [confirmed, setConfirmed] = useState<boolean | null>(null);

  useInput((input, key) => {
    if (confirmed !== null) return; // already decided

    const lower = input.toLowerCase();
    if (lower === 'y' || key.return) {
      setConfirmed(true);
      onDecision(true);
    } else if (lower === 'n') {
      setConfirmed(false);
      onDecision(false);
    }
  });

  return (
    <Box
      flexDirection="column"
      borderStyle="double"
      borderColor="red"
      paddingX={2}
      paddingY={1}
    >
      {/* Header */}
      <Box marginBottom={1}>
        <Text bold color="red">
          CRITICAL FAILURE — Wave {waveId}
        </Text>
      </Box>

      {/* Failed task info */}
      <Box marginBottom={1}>
        <Text>Failed task: <Text color="red" bold>{failedTask}</Text></Text>
      </Box>

      {/* Warning about consequences */}
      <Box
        flexDirection="column"
        borderStyle="single"
        borderColor="yellow"
        paddingX={1}
        marginBottom={1}
      >
        <Text color="yellow" bold>WARNING: Aggressive cleanup mode</Text>
        <Text color="yellow">Rollback will run: git reset --hard + git clean -fd</Text>
        <Text color="yellow">ALL untracked files will be permanently deleted.</Text>
        <Text color="yellow">This action cannot be undone.</Text>
      </Box>

      {/* Decision prompt */}
      {confirmed === null ? (
        <Box flexDirection="column">
          <Text>Restore to previous stable state?</Text>
          <Text>
            <Text color="green" bold>[Y]</Text>
            <Text> Yes, rollback  </Text>
            <Text color="red" bold>[n]</Text>
            <Text> No, keep current state</Text>
          </Text>
        </Box>
      ) : (
        <Box>
          <Text color={confirmed ? 'green' : 'yellow'}>
            {confirmed
              ? 'Rollback initiated — restoring previous stable state...'
              : 'Keeping current state — wave marked as FAILED.'}
          </Text>
        </Box>
      )}
    </Box>
  );
}
