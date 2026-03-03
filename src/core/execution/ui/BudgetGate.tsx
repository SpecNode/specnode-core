import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';

export interface BudgetGateProps {
  currentSpend: number;
  limit: number;
  onDecision: (newLimit: number | null) => void;
}

/**
 * BudgetGate renders an interactive prompt when the token budget limit is reached.
 * The user can either enter a new (higher) budget limit or abort execution.
 *
 * Suspends wave execution until the user makes a choice.
 * Calls onDecision(newLimit) with the parsed number, or onDecision(null) to abort.
 */
export function BudgetGate({ currentSpend, limit, onDecision }: BudgetGateProps) {
  const [inputValue, setInputValue] = useState('');
  const [mode, setMode] = useState<'menu' | 'input'>('menu');

  useInput((input, key) => {
    if (mode === 'menu') {
      if (input === '1') {
        setMode('input');
      } else if (input === '2' || input === 'q' || key.escape) {
        onDecision(null);
      }
    } else if (mode === 'input') {
      if (key.return) {
        const parsed = parseInt(inputValue, 10);
        if (!isNaN(parsed) && parsed > currentSpend) {
          onDecision(parsed);
        } else {
          // Invalid input — reset
          setInputValue('');
        }
      } else if (key.backspace || key.delete) {
        setInputValue(prev => prev.slice(0, -1));
      } else if (key.escape) {
        setMode('menu');
        setInputValue('');
      } else if (/^\d$/.test(input)) {
        setInputValue(prev => prev + input);
      }
    }
  });

  const usagePercent = limit > 0 ? Math.round((currentSpend / limit) * 100) : 0;

  return (
    <Box
      flexDirection="column"
      borderStyle="double"
      borderColor="yellow"
      paddingX={2}
      paddingY={1}
    >
      {/* Header */}
      <Box marginBottom={1}>
        <Text bold color="yellow">
          BUDGET LIMIT REACHED
        </Text>
      </Box>

      {/* Budget info */}
      <Box flexDirection="column" marginBottom={1}>
        <Text>
          Current spend: <Text color="yellow" bold>{currentSpend.toLocaleString()}</Text> tokens
        </Text>
        <Text>
          Budget limit:  <Text color="red" bold>{limit.toLocaleString()}</Text> tokens
        </Text>
        <Text>
          Usage: <Text color={usagePercent >= 100 ? 'red' : 'yellow'} bold>{usagePercent}%</Text>
        </Text>
      </Box>

      {mode === 'menu' ? (
        <Box flexDirection="column">
          <Text>Choose an action:</Text>
          <Text color="cyan">  [1] Enter new budget limit</Text>
          <Text color="red">  [2] Abort execution</Text>
        </Box>
      ) : (
        <Box flexDirection="column">
          <Text>Enter new budget limit (tokens, must be &gt; {currentSpend.toLocaleString()}):</Text>
          <Box>
            <Text color="cyan">&gt; </Text>
            <Text>{inputValue}</Text>
            <Text color="cyan">_</Text>
          </Box>
          <Text dimColor>[Enter] confirm  [Esc] back</Text>
        </Box>
      )}
    </Box>
  );
}
