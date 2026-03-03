import React, { useState, useEffect } from 'react';
import { Box, Text, useInput } from 'ink';
import type { ProjectSnapshot } from '../types.js';
import type { RepomapEntry } from '../../mapper/types.js';

export interface TreeViewProps {
  snapshot: ProjectSnapshot;
  onLoadRepomap: () => RepomapEntry[];
}

export function TreeView({ snapshot, onLoadRepomap }: TreeViewProps): React.ReactElement {
  const [entries, setEntries] = useState<RepomapEntry[] | null>(snapshot.repomapEntries);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showingDetail, setShowingDetail] = useState(false);
  const [searchMode, setSearchMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [fileFilter, setFileFilter] = useState<string>('all');
  const [frame, setFrame] = useState(0);

  const frames = ['|', '/', '-', '\\'];

  useEffect(() => {
    if (loading) {
      const id = setInterval(() => setFrame(f => (f + 1) % frames.length), 80);
      return () => clearInterval(id);
    }
  }, [loading]);

  useEffect(() => {
    if (entries === null && !loading) {
      setLoading(true);
      try {
        const loaded = onLoadRepomap();
        setEntries(loaded);
      } catch {
        setEntries([]);
      }
      setLoading(false);
    }
  }, []);

  // Filter entries
  const filteredEntries = (entries || []).filter(e => {
    if (searchQuery) {
      if (!e.relativePath.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    }
    if (fileFilter === '.ts') return e.relativePath.endsWith('.ts') && !e.relativePath.endsWith('.tsx') && !e.relativePath.includes('.test.') && !e.relativePath.includes('.spec.');
    if (fileFilter === '.tsx') return e.relativePath.endsWith('.tsx');
    if (fileFilter === '.test.ts') return e.relativePath.includes('.test.') || e.relativePath.includes('.spec.');
    return true;
  });

  const filterCycle = ['all', '.ts', '.tsx', '.test.ts'];

  useInput((input, key) => {
    if (searchMode) {
      if (key.escape) {
        setSearchMode(false);
        setSearchQuery('');
        return;
      }
      if (key.backspace || key.delete) {
        setSearchQuery(prev => prev.slice(0, -1));
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setSearchQuery(prev => prev + input);
        setSelectedIndex(0);
      }
      return;
    }

    if (showingDetail) {
      if (key.escape) setShowingDetail(false);
      return;
    }

    if (input === '/') {
      setSearchMode(true);
      return;
    }

    if (input === 'f') {
      const currentIdx = filterCycle.indexOf(fileFilter);
      setFileFilter(filterCycle[(currentIdx + 1) % filterCycle.length]);
      setSelectedIndex(0);
      return;
    }

    if (key.upArrow) {
      setSelectedIndex(prev => Math.max(0, prev - 1));
    } else if (key.downArrow) {
      setSelectedIndex(prev => Math.min(filteredEntries.length - 1, prev + 1));
    } else if (key.return && filteredEntries.length > 0) {
      setShowingDetail(true);
    }
  });

  if (loading) {
    return <Text color="cyan">{frames[frame]} Loading codebase tree...</Text>;
  }

  if (!entries || entries.length === 0) {
    return (
      <Box flexDirection="column">
        <Text>No codebase map available.</Text>
        <Text dimColor>Run `sn project map` to scan your repository.</Text>
      </Box>
    );
  }

  if (showingDetail && filteredEntries.length > 0) {
    const entry = filteredEntries[selectedIndex];
    return (
      <Box flexDirection="column" borderStyle="single" paddingX={1}>
        <Text bold>{entry.relativePath}</Text>
        <Text>Full path: {entry.path}</Text>
        <Text>Tokens: {entry.tokens}</Text>
        <Text>Connectivity: {entry.connectivityScore}</Text>
        <Text>Symbols ({entry.symbols.length}):</Text>
        {entry.symbols.slice(0, 20).map((s, i) => <Text key={i} dimColor>  {s.kind} {s.name}</Text>)}
        <Text>Imports ({entry.imports.length}):</Text>
        {entry.imports.slice(0, 10).map((imp, i) => <Text key={i} dimColor>  {imp}</Text>)}
        <Text dimColor>Press Escape to close</Text>
      </Box>
    );
  }

  // Virtual scrolling
  const termHeight = 20;
  const halfHeight = Math.floor(termHeight / 2);
  const startIdx = Math.max(0, selectedIndex - halfHeight);
  const endIdx = Math.min(filteredEntries.length, startIdx + termHeight);
  const visibleEntries = filteredEntries.slice(startIdx, endIdx);

  // Group by directory for tree rendering
  return (
    <Box flexDirection="column">
      {searchMode && (
        <Box>
          <Text color="cyan">Search: {searchQuery}_</Text>
        </Box>
      )}
      <Text dimColor>Showing {filteredEntries.length} of {entries.length} files | Filter: {fileFilter} | f:cycle filter</Text>
      {visibleEntries.map((entry, i) => {
        const globalIdx = startIdx + i;
        const isSelected = globalIdx === selectedIndex;
        const connColor = entry.connectivityScore <= 3 ? 'green' : entry.connectivityScore <= 6 ? 'yellow' : 'red';
        return (
          <Box key={entry.path} flexDirection="row">
            <Text inverse={isSelected}>
              {entry.relativePath}
            </Text>
            <Text dimColor> ({entry.tokens} tokens)</Text>
            <Text dimColor> ({entry.symbols.length} symbols)</Text>
            <Text color={connColor}> [{entry.connectivityScore}]</Text>
          </Box>
        );
      })}
    </Box>
  );
}
