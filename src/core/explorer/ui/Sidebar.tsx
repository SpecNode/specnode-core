import React from 'react';
import { Box, Text } from 'ink';
import type { ExplorerView } from '../types.js';

export interface SidebarItem {
  view: ExplorerView;
  label: string;
  key: string;
  group: 'project' | 'engine';
}

export const SIDEBAR_ITEMS: SidebarItem[] = [
  { view: 'home', label: 'Home', key: '1', group: 'project' },
  { view: 'phases', label: 'Phases', key: '2', group: 'project' },
  { view: 'detail', label: 'Detail', key: '3', group: 'project' },
  { view: 'health', label: 'Health', key: '4', group: 'project' },
  { view: 'tree', label: 'Tree', key: '5', group: 'project' },
  { view: 'activity', label: 'Activity', key: '6', group: 'engine' },
  { view: 'roadmap', label: 'Roadmap', key: '7', group: 'engine' },
  { view: 'agents', label: 'Agents', key: '8', group: 'engine' },
];

export interface SidebarProps {
  items: SidebarItem[];
  selectedIndex: number;
  activeView: ExplorerView;
  focused: boolean;
}

export function Sidebar({ items, selectedIndex, activeView, focused }: SidebarProps): React.ReactElement {
  let lastGroup = '';

  return (
    <Box
      width={24}
      flexDirection="column"
      borderStyle="single"
      borderColor={focused ? 'cyan' : 'gray'}
      paddingX={1}
    >
      {items.map((item, i) => {
        const showGroupHeader = item.group !== lastGroup;
        lastGroup = item.group;
        const isSelected = i === selectedIndex && focused;
        const isActive = item.view === activeView;
        const prefix = isSelected ? '> ' : '  ';

        return (
          <React.Fragment key={item.view}>
            {showGroupHeader && i > 0 && <Text> </Text>}
            {showGroupHeader && (
              <Text dimColor bold>
                {item.group === 'project' ? 'Project' : 'Engine'}
              </Text>
            )}
            <Text
              inverse={isSelected}
              bold={isActive}
              color={isActive ? 'cyan' : undefined}
            >
              {prefix}{item.label.padEnd(14)}[{item.key}]
            </Text>
          </React.Fragment>
        );
      })}
    </Box>
  );
}
