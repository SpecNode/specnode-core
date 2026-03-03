import React from 'react';
import { Box, Text } from 'ink';
import type { ExplorerView, FocusZone } from '../types.js';

export interface StatusBarProps {
  currentView: ExplorerView;
  focusZone?: FocusZone;
  showPalette?: boolean;
  extraHints?: string[];
}

export function StatusBar({ currentView, focusZone, showPalette, extraHints }: StatusBarProps): React.ReactElement {
  if (showPalette) {
    return (
      <Box borderStyle="single" paddingX={1}>
        <Text dimColor>Enter:select  Esc:close  up/dn:navigate</Text>
      </Box>
    );
  }

  let hints = 'Tab:focus  ::palette  1-8:jump  q:quit  r:refresh  ?:help';

  switch (currentView) {
    case 'phases':
      hints += '  up/dn:select  Enter:detail';
      break;
    case 'detail':
      hints += '  Esc:back  up/dn:select';
      break;
    case 'tree':
      hints += '  up/dn:select  Enter:detail  /:search';
      break;
    case 'activity':
      hints += '  up/dn:scroll';
      break;
    case 'roadmap':
      hints += '  up/dn:scroll';
      break;
    case 'agents':
      hints += '  Tab:panels  up/dn:scroll';
      break;
  }

  if (extraHints && extraHints.length > 0) {
    hints += '  ' + extraHints.join('  ');
  }

  return (
    <Box borderStyle="single" paddingX={1}>
      <Text dimColor>{hints}</Text>
    </Box>
  );
}
