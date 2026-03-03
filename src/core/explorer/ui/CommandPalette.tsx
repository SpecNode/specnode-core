import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import type { SkillEntry } from '../types.js';

export interface CommandPaletteProps {
  skills: SkillEntry[];
  onSelect: (name: string) => void;
  onDismiss: () => void;
}

export function filterSkills(skills: SkillEntry[], query: string): SkillEntry[] {
  if (!query) return skills;
  const q = query.toLowerCase();
  return skills.filter(
    s => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)
  );
}

export function CommandPalette({ skills, onSelect, onDismiss }: CommandPaletteProps): React.ReactElement {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const filtered = filterSkills(skills, query);
  const maxVisible = 12;
  const visible = filtered.slice(0, maxVisible);

  useInput((input, key) => {
    if (key.escape) {
      onDismiss();
      return;
    }
    if (key.return) {
      if (visible.length > 0 && selectedIndex < visible.length) {
        onSelect(visible[selectedIndex].name);
      }
      return;
    }
    if (key.upArrow) {
      setSelectedIndex(prev => Math.max(0, prev - 1));
      return;
    }
    if (key.downArrow) {
      setSelectedIndex(prev => Math.min(visible.length - 1, prev + 1));
      return;
    }
    if (key.backspace || key.delete) {
      setQuery(prev => prev.slice(0, -1));
      setSelectedIndex(0);
      return;
    }
    if (input && !key.ctrl && !key.meta) {
      setQuery(prev => prev + input);
      setSelectedIndex(0);
    }
  });

  return (
    <Box
      flexDirection="column"
      borderStyle="double"
      borderColor="cyan"
      paddingX={1}
      width="80%"
    >
      <Text bold color="cyan">Command Palette</Text>
      <Box>
        <Text color="cyan">&gt; </Text>
        <Text>{query}<Text dimColor>_</Text></Text>
      </Box>
      <Text dimColor>{filtered.length} matching commands</Text>
      <Text> </Text>
      {visible.length === 0 ? (
        <Text dimColor>No matching commands.</Text>
      ) : (
        visible.map((skill, i) => (
          <Box key={skill.name} flexDirection="row">
            <Text inverse={i === selectedIndex}>
              <Text color="cyan" bold={i === selectedIndex}>sn:{skill.name}</Text>
              <Text dimColor> — {skill.description.substring(0, 50)}</Text>
            </Text>
          </Box>
        ))
      )}
      <Text> </Text>
      <Text dimColor>Enter:select  Esc:close  up/dn:navigate</Text>
    </Box>
  );
}
