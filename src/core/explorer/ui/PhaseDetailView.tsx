import React, { useState, useMemo } from 'react';
import { Box, Text, useInput } from 'ink';
import type { ProjectSnapshot } from '../types.js';
import { topoSort } from './shared/topoSort.js';

export interface PhaseDetailViewProps {
  phaseNumber: number;
  snapshot: ProjectSnapshot;
  nodeDependencies: Map<string, string[]>;
  onBack: () => void;
}

export function PhaseDetailView({ phaseNumber, snapshot, nodeDependencies, onBack }: PhaseDetailViewProps): React.ReactElement {
  const [selectedNodeIndex, setSelectedNodeIndex] = useState(0);
  const [showingDetail, setShowingDetail] = useState(false);

  const roadmapPhase = snapshot.roadmapPhases.find(p => p.number === phaseNumber);

  // Match phase ID using prefix regex
  const phaseRegex = new RegExp(`^${phaseNumber}(?:\\D|$)`);
  const phaseInfo = snapshot.phases.find(p => phaseRegex.test(p.id) || p.id === String(phaseNumber));
  const phaseNodes = snapshot.dagNodes.filter(n => {
    if (phaseInfo) return n.phase_id === phaseInfo.id;
    return false;
  });

  const { sorted: sortedNodes, depths, cycleDetected } = useMemo(
    () => topoSort(phaseNodes, nodeDependencies),
    [phaseNodes, nodeDependencies]
  );

  useInput((_input, key) => {
    if (showingDetail) {
      if (key.escape) setShowingDetail(false);
      return;
    }
    if (key.upArrow) {
      setSelectedNodeIndex(prev => Math.max(0, prev - 1));
    } else if (key.downArrow) {
      setSelectedNodeIndex(prev => Math.min(sortedNodes.length - 1, prev + 1));
    } else if (key.return && sortedNodes.length > 0) {
      setShowingDetail(true);
    } else if (key.escape) {
      onBack();
    }
  });

  const statusIcon = (status: string) => {
    switch (status) {
      case 'success': return { icon: '+', color: 'green' };
      case 'failed': return { icon: 'x', color: 'red' };
      case 'running': return { icon: '~', color: 'cyan' };
      default: return { icon: 'o', color: 'gray' };
    }
  };

  const typeLabel = (t: string) => {
    switch (t) {
      case 'test': return '[test]';
      case 'implementation': return '[impl]';
      case 'mcp_tool': return '[mcp]';
      case 'manual_confirmation': return '[manual]';
      default: return `[${t}]`;
    }
  };

  if (showingDetail && sortedNodes.length > 0) {
    const node = sortedNodes[selectedNodeIndex];
    const upstream = nodeDependencies.get(node.id) || [];
    return (
      <Box flexDirection="column" borderStyle="double" paddingX={1}>
        <Text bold>Node Detail: {node.name}</Text>
        {node.abstract && <Text>Abstract: {node.abstract}</Text>}
        <Text>Status: {node.status}</Text>
        <Text>Type: {node.node_type}</Text>
        {node.command && <Text>Command: {node.command.substring(0, 120)}</Text>}
        {node.validation_cmd && <Text>Validation: {node.validation_cmd}</Text>}
        <Text>Retries: {node.retry_count}</Text>
        <Text>Dependencies: {upstream.length > 0 ? upstream.join(', ') : 'none'}</Text>
        <Text dimColor>Press Escape to close</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column">
      <Box flexDirection="column" borderStyle="single" paddingX={1} marginBottom={1}>
        <Text bold>Phase {phaseNumber}: {roadmapPhase?.name ?? 'Unknown'}</Text>
        {roadmapPhase && (
          <>
            {roadmapPhase.goal && <Text>Goal: {roadmapPhase.goal}</Text>}
            <Text>Status: {roadmapPhase.status} | Milestone: {roadmapPhase.milestone} | Plans: {roadmapPhase.planCount}</Text>
            {roadmapPhase.featureSlug && <Text>Feature: #{roadmapPhase.featureNumber} {roadmapPhase.featureSlug}</Text>}
            <Text>Depends on: {roadmapPhase.dependsOn.length > 0 ? roadmapPhase.dependsOn.map(d => `Phase ${d}`).join(', ') : 'No dependencies'}</Text>
            {roadmapPhase.successCriteria.length > 0 && (
              <Box flexDirection="column">
                <Text bold>Success Criteria:</Text>
                {roadmapPhase.successCriteria.map((sc, i) => <Text key={i}> {i + 1}. {sc}</Text>)}
              </Box>
            )}
          </>
        )}
      </Box>

      {cycleDetected && <Text color="yellow">Warning: Cycle detected in DAG dependencies for phase {phaseNumber}</Text>}

      {sortedNodes.length === 0 ? (
        <Text dimColor>{`No plan generated for Phase ${phaseNumber}. Run \`sn phase plan ${phaseNumber}\` to create a plan.`}</Text>
      ) : (
        <Box flexDirection="column">
          {sortedNodes.map((node, i) => {
            const { icon, color } = statusIcon(node.status);
            const depth = depths.get(node.id) || 0;
            const indent = '  '.repeat(depth);
            const connector = depth > 0 ? '|-- ' : '';
            const isSelected = i === selectedNodeIndex;
            return (
              <Box key={node.id} flexDirection="row">
                <Text color={color}>{icon} </Text>
                <Text inverse={isSelected}>
                  {indent}{connector}{node.name.substring(0, 80)} <Text dimColor>{typeLabel(node.node_type)}</Text>
                  {node.retry_count > 0 && <Text color="yellow"> (retry: {node.retry_count})</Text>}
                </Text>
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
}
