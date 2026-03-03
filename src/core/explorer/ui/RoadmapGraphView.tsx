import React, { useState, useMemo } from 'react';
import { Box, Text, useInput } from 'ink';
import type { ProjectSnapshot, RoadmapPhase } from '../types.js';
import { topoSort } from './shared/topoSort.js';

export interface RoadmapGraphViewProps {
  snapshot: ProjectSnapshot;
}

export interface GraphRow {
  phase: RoadmapPhase;
  depth: number;
  children: number[];
}

export function buildGraphRows(phases: RoadmapPhase[]): GraphRow[] {
  if (phases.length === 0) return [];

  // Build dependency map: for topoSort, deps maps nodeId -> upstream IDs
  const deps = new Map<string, string[]>();
  const phaseNodes = phases.map(p => ({ id: String(p.number), phase: p }));

  for (const p of phases) {
    deps.set(String(p.number), p.dependsOn.map(String));
  }

  const { sorted, depths } = topoSort(phaseNodes, deps);

  // Build children map
  const childrenMap = new Map<number, number[]>();
  for (const p of phases) {
    for (const dep of p.dependsOn) {
      if (!childrenMap.has(dep)) childrenMap.set(dep, []);
      childrenMap.get(dep)!.push(p.number);
    }
  }

  return sorted.map(node => ({
    phase: node.phase,
    depth: depths.get(node.id) || 0,
    children: childrenMap.get(node.phase.number) || [],
  }));
}

function phaseColor(phase: RoadmapPhase): string {
  if (phase.completed || phase.status === 'shipped') return 'green';
  if (phase.status === 'in-progress' || phase.status === 'executing') return 'cyan';
  return 'gray';
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.substring(0, max - 1) + '~' : s;
}

export function RoadmapGraphView({ snapshot }: RoadmapGraphViewProps): React.ReactElement {
  const [scrollOffset, setScrollOffset] = useState(0);

  const rows = useMemo(() => buildGraphRows(snapshot.roadmapPhases), [snapshot.roadmapPhases]);

  useInput((_input, key) => {
    if (key.upArrow) setScrollOffset(prev => Math.max(0, prev - 1));
    else if (key.downArrow) setScrollOffset(prev => Math.min(Math.max(0, rows.length - 15), prev + 1));
  });

  if (rows.length === 0) {
    return (
      <Box flexDirection="column">
        <Text bold>Roadmap Graph</Text>
        <Text dimColor>No roadmap phases found. Create a roadmap to see the dependency graph.</Text>
      </Box>
    );
  }

  // Group by depth for horizontal layout
  const depthGroups = new Map<number, GraphRow[]>();
  for (const row of rows) {
    if (!depthGroups.has(row.depth)) depthGroups.set(row.depth, []);
    depthGroups.get(row.depth)!.push(row);
  }

  const maxDepth = Math.max(...rows.map(r => r.depth));
  const termHeight = 18;
  const visible = rows.slice(scrollOffset, scrollOffset + termHeight);

  return (
    <Box flexDirection="column">
      <Text bold>Roadmap Graph ({rows.length} phases, {maxDepth + 1} layers)</Text>
      <Text dimColor>up/dn:scroll</Text>
      <Text> </Text>
      {visible.map((row) => {
        const indent = '  '.repeat(row.depth);
        const label = `[${row.phase.number} ${truncate(row.phase.name, 20)}]`;
        const arrow = row.children.length > 0
          ? ' --> ' + row.children.map(c => `[${c}]`).join(', ')
          : '';
        return (
          <Box key={row.phase.number} flexDirection="row">
            <Text>{indent}</Text>
            <Text color={phaseColor(row.phase)} bold={row.phase.status === 'in-progress'}>
              {label}
            </Text>
            <Text dimColor>{arrow}</Text>
          </Box>
        );
      })}
      {rows.length > termHeight && (
        <Text dimColor>{scrollOffset + 1}-{Math.min(scrollOffset + termHeight, rows.length)} of {rows.length}</Text>
      )}
    </Box>
  );
}
