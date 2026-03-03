import React, { useState, useEffect } from 'react';
import { Box, Text, useInput } from 'ink';
import type { AgentRunInfo, MoaRunInfo } from '../types.js';

export interface AgentDashboardViewProps {
  onLoad: () => { subagentRuns: AgentRunInfo[]; moaRuns: MoaRunInfo[] };
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return '--';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}m`;
}

export function formatTokens(n: number | null): string {
  if (n === null) return '--';
  if (n < 1000) return String(n);
  return `${(n / 1000).toFixed(1)}k`;
}

function statusColor(status: string): string {
  switch (status) {
    case 'completed': case 'success': return 'green';
    case 'running': case 'pending': return 'cyan';
    case 'failed': case 'error': return 'red';
    default: return 'white';
  }
}

export function AgentDashboardView({ onLoad }: AgentDashboardViewProps): React.ReactElement {
  const [data, setData] = useState<{ subagentRuns: AgentRunInfo[]; moaRuns: MoaRunInfo[] } | null>(null);
  const [activePanel, setActivePanel] = useState<'subagent' | 'moa'>('subagent');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (data === null) {
      try {
        setData(onLoad());
      } catch {
        setData({ subagentRuns: [], moaRuns: [] });
      }
    }
  }, []);

  useInput((input, key) => {
    if (input === '\t' || (key.tab)) {
      setActivePanel(prev => prev === 'subagent' ? 'moa' : 'subagent');
      setSelectedIndex(0);
      return;
    }
    const items = activePanel === 'subagent' ? (data?.subagentRuns || []) : (data?.moaRuns || []);
    if (key.upArrow) setSelectedIndex(prev => Math.max(0, prev - 1));
    else if (key.downArrow) setSelectedIndex(prev => Math.min(items.length - 1, prev + 1));
  });

  if (data === null) {
    return <Text color="cyan">Loading agent data...</Text>;
  }

  const { subagentRuns, moaRuns } = data;

  if (subagentRuns.length === 0 && moaRuns.length === 0) {
    return (
      <Box flexDirection="column">
        <Text bold>Agent Dashboard</Text>
        <Text dimColor>No agent runs yet — runs appear here when Hermes subagents or MoA pipelines execute.</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column">
      <Text bold>Agent Dashboard</Text>
      <Box flexDirection="row" marginBottom={1}>
        <Text inverse={activePanel === 'subagent'} color={activePanel === 'subagent' ? 'cyan' : undefined}>
          {' Subagents ({subagentRuns.length}) '}
        </Text>
        <Text> | </Text>
        <Text inverse={activePanel === 'moa'} color={activePanel === 'moa' ? 'cyan' : undefined}>
          {' MoA Runs ({moaRuns.length}) '}
        </Text>
        <Text dimColor>  Tab:switch panels</Text>
      </Box>

      {activePanel === 'subagent' && (
        <Box flexDirection="column">
          <Text dimColor>{'Name'.padEnd(20)} {'Model'.padEnd(15)} {'Status'.padEnd(12)} {'Duration'.padEnd(10)} Tokens</Text>
          {subagentRuns.length === 0 ? (
            <Text dimColor>No subagent runs recorded.</Text>
          ) : (
            subagentRuns.slice(0, 20).map((run, i) => (
              <Box key={run.id} flexDirection="row">
                <Text inverse={i === selectedIndex}>
                  <Text>{run.name.substring(0, 19).padEnd(20)}</Text>
                  <Text dimColor>{run.model.substring(0, 14).padEnd(15)}</Text>
                  <Text color={statusColor(run.status)}>{run.status.padEnd(12)}</Text>
                  <Text>{formatDuration(run.durationMs).padEnd(10)}</Text>
                  <Text dimColor>{formatTokens(run.inputTokens)}/{formatTokens(run.outputTokens)}</Text>
                </Text>
              </Box>
            ))
          )}
        </Box>
      )}

      {activePanel === 'moa' && (
        <Box flexDirection="column">
          <Text dimColor>{'ID'.padEnd(12)} {'Status'.padEnd(12)} {'Layers'.padEnd(8)} {'Props'.padEnd(8)} {'Duration'.padEnd(10)} Tokens</Text>
          {moaRuns.length === 0 ? (
            <Text dimColor>No MoA runs recorded.</Text>
          ) : (
            moaRuns.slice(0, 20).map((run, i) => (
              <Box key={run.id} flexDirection="row">
                <Text inverse={i === selectedIndex}>
                  <Text>{run.id.substring(0, 11).padEnd(12)}</Text>
                  <Text color={statusColor(run.status)}>{run.status.padEnd(12)}</Text>
                  <Text>{String(run.layerCount).padEnd(8)}</Text>
                  <Text>{String(run.totalProposals).padEnd(8)}</Text>
                  <Text>{formatDuration(run.durationMs).padEnd(10)}</Text>
                  <Text dimColor>{formatTokens(run.inputTokens)}/{formatTokens(run.outputTokens)}</Text>
                </Text>
              </Box>
            ))
          )}
        </Box>
      )}
    </Box>
  );
}
