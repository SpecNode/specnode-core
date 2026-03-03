import React from 'react';
import { Box } from 'ink';

export interface SidebarLayoutProps {
  sidebar: React.ReactElement;
  children: React.ReactElement;
}

export function SidebarLayout({ sidebar, children }: SidebarLayoutProps): React.ReactElement {
  return (
    <Box flexDirection="row">
      {sidebar}
      <Box flexGrow={1} flexDirection="column" paddingLeft={1}>
        {children}
      </Box>
    </Box>
  );
}
