import React, { useState, useEffect } from 'react';
import { Box, Text, useInput } from 'ink';
import type { ActivityEntry } from '../types.js';

export interface ActivityLogViewProps {
  onLoad: () => ActivityEntry[];
}

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const TYPE_COLORS: Record<string, string> = {
  discuss: 'cyan',
  plan: 'blue',
  execute: 'green',
  verify: 'yellow',
  ship: 'magenta',
};

const TYPE_ICONS: Record<string, string> = {
  discuss: '[D]',
  plan: '[P]',
  execute: '[E]',
  verify: '[V]',
  ship: '[S]',
};

export { formatRelativeTime, TYPE_COLORS, TYPE_ICONS };

export function ActivityLogView({ onLoad }: ActivityLogViewProps): React.ReactElement {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (entries === null) {
      try {
        setEntries(onLoad());
      } catch {
        setEntries([]);
      }
    }
  }, []);

  useInput((_input, key) => {
    if (!entries) return;
    if (key.upArrow) {
      setSelectedIndex(prev => Math.max(0, prev - 1));
    } else if (key.downArrow) {
      setSelectedIndex(prev => Math.min(entries.length - 1, prev + 1));
    }
  });

  if (entries === null) {
    return <Text color="cyan">Loading activity log...</Text>;
  }

  if (entries.length === 0) {
    return (
      <Box flexDirection="column">
        <Text bold>Activity Log</Text>
        <Text dimColor>No activity recorded yet. Phase lifecycle events will appear here as you discuss, plan, execute, verify, and ship phases.</Text>
      </Box>
    );
  }

  // Virtual scrolling
  const termHeight = 20;
  const halfHeight = Math.floor(termHeight / 2);
  const startIdx = Math.max(0, selectedIndex - halfHeight);
  const endIdx = Math.min(entries.length, startIdx + termHeight);
  const visible = entries.slice(startIdx, endIdx);

  return (
    <Box flexDirection="column">
      <Text bold>Activity Log ({entries.length} events)</Text>
      <Text dimColor>Showing {startIdx + 1}-{endIdx} of {entries.length}</Text>
      {visible.map((entry, i) => {
        const globalIdx = startIdx + i;
        const isSelected = globalIdx === selectedIndex;
        const color = TYPE_COLORS[entry.type] || 'white';
        const icon = TYPE_ICONS[entry.type] || '[?]';
        const time = formatRelativeTime(entry.timestamp);

        return (
          <Box key={`${entry.timestamp}-${i}`} flexDirection="row">
            <Text inverse={isSelected}>
              <Text dimColor>{time.padEnd(8)}</Text>
              <Text color={color}>{icon}</Text>
              <Text> P{entry.phaseNumber} </Text>
              <Text>{entry.description}</Text>
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}
