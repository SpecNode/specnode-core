import React from 'react';
import { Box, Text } from 'ink';
import type { ExplorerView } from '../types.js';

export interface HeaderProps {
  projectName: string;
  currentView: ExplorerView;
  healthScore: number | null;
}

export function Header({ projectName, currentView, healthScore }: HeaderProps): React.ReactElement {
  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  return (
    <Box flexDirection="row" justifyContent="space-between" borderStyle="single" paddingX={1}>
      <Text bold color="white">{projectName}</Text>
      <Text color="cyan">{capitalize(currentView)}</Text>
      <Text
        color={healthScore === null ? undefined : healthScore >= 70 ? 'green' : healthScore >= 50 ? 'yellow' : 'red'}
        dimColor={healthScore === null}
      >
        Score: {healthScore !== null ? healthScore : '--'}
      </Text>
    </Box>
  );
}
