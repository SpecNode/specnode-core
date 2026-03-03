import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import type { ProjectSnapshot } from '../types.js';

export interface PhaseListViewProps {
  snapshot: ProjectSnapshot;
  onSelectPhase: (phaseNumber: number) => void;
}

export function PhaseListView({ snapshot, onSelectPhase }: PhaseListViewProps): React.ReactElement {
  const phases = snapshot.roadmapPhases;
  const [selectedIndex, setSelectedIndex] = useState(0);

  useInput((_input, key) => {
    if (key.upArrow) {
      setSelectedIndex(prev => Math.max(0, prev - 1));
    } else if (key.downArrow) {
      setSelectedIndex(prev => Math.min(phases.length - 1, prev + 1));
    } else if (key.return && phases.length > 0) {
      onSelectPhase(phases[selectedIndex].number);
    }
  });

  if (phases.length === 0) {
    return <Text dimColor>No roadmap data available</Text>;
  }

  // Group by milestone
  const milestoneGroups = new Map<string, typeof phases>();
  for (const phase of phases) {
    const group = milestoneGroups.get(phase.milestone) || [];
    group.push(phase);
    milestoneGroups.set(phase.milestone, group);
  }

  let globalIndex = 0;
  const elements: React.ReactElement[] = [];

  for (const [milestone, group] of milestoneGroups) {
    elements.push(
      <Text key={`ms-${milestone}`} dimColor bold>{`--- ${milestone} ---`}</Text>
    );
    for (const phase of group) {
      const idx = globalIndex;
      const isSelected = idx === selectedIndex;
      let icon: string;
      let iconColor: string;
      if (phase.completed) { icon = '+'; iconColor = 'green'; }
      else if (phase.planCount !== 'TBD' && phase.planCount !== '0/TBD') { icon = '~'; iconColor = 'cyan'; }
      else { icon = 'o'; iconColor = 'gray'; }

      elements.push(
        <Box key={`phase-${phase.number}`} flexDirection="row">
          <Text color={iconColor}>{icon} </Text>
          <Text inverse={isSelected}>
            Phase {phase.number}: {phase.name} ({phase.planCount}) -- {phase.milestone}
          </Text>
        </Box>
      );
      globalIndex++;
    }
  }

  return <Box flexDirection="column">{elements}</Box>;
}
