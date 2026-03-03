import React, { useState, useCallback } from 'react';
import { Box, Text, useInput, useApp, render } from 'ink';
import type { Instance } from 'ink';
import type { ProjectSnapshot, ExplorerView, FocusZone, ActivityEntry, AgentRunInfo, MoaRunInfo, SkillEntry } from '../types.js';
import type { RepomapEntry } from '../../mapper/types.js';
import { Header } from './Header.js';
import { StatusBar } from './StatusBar.js';
import { HomeView } from './HomeView.js';
import { PhaseListView } from './PhaseListView.js';
import { PhaseDetailView } from './PhaseDetailView.js';
import { HealthView } from './HealthView.js';
import { TreeView } from './TreeView.js';
import { ActivityLogView } from './ActivityLogView.js';
import { RoadmapGraphView } from './RoadmapGraphView.js';
import { AgentDashboardView } from './AgentDashboardView.js';
import { CommandPalette } from './CommandPalette.js';
import { Sidebar, SIDEBAR_ITEMS } from './Sidebar.js';
import { SidebarLayout } from './SidebarLayout.js';

export interface AppProps {
  snapshot: ProjectSnapshot;
  initialView: ExplorerView;
  initialPhase: number | null;
  onRefresh: () => ProjectSnapshot;
  onLoadRepomap: () => RepomapEntry[];
  onLoadActivity: () => ActivityEntry[];
  onLoadAgentRuns: () => { subagentRuns: AgentRunInfo[]; moaRuns: MoaRunInfo[] };
  onLoadSkills: () => SkillEntry[];
  nodeDependencies: Map<string, string[]>;
}

const VIEW_KEYS: Record<string, ExplorerView> = {
  '1': 'home', '2': 'phases', '3': 'detail', '4': 'health',
  '5': 'tree', '6': 'activity', '7': 'roadmap', '8': 'agents',
};

export function App(props: AppProps): React.ReactElement {
  const [currentView, setCurrentView] = useState<ExplorerView>(
    props.initialPhase ? 'detail' : props.initialView
  );
  const [snapshot, setSnapshot] = useState(props.snapshot);
  const [selectedPhaseNumber, setSelectedPhaseNumber] = useState<number | null>(props.initialPhase);
  const [showHelp, setShowHelp] = useState(false);
  const [focusZone, setFocusZone] = useState<FocusZone>('sidebar');
  const [sidebarIndex, setSidebarIndex] = useState(
    SIDEBAR_ITEMS.findIndex(i => i.view === (props.initialPhase ? 'detail' : props.initialView))
  );
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);
  const [skills] = useState<SkillEntry[]>(() => {
    try { return props.onLoadSkills(); } catch { return []; }
  });

  const app = useApp();

  const handleSelectPhase = useCallback((phaseNumber: number) => {
    setSelectedPhaseNumber(phaseNumber);
    setCurrentView('detail');
    setSidebarIndex(SIDEBAR_ITEMS.findIndex(i => i.view === 'detail'));
  }, []);

  const handleBack = useCallback(() => {
    setCurrentView('phases');
    setSidebarIndex(SIDEBAR_ITEMS.findIndex(i => i.view === 'phases'));
  }, []);

  const activateView = useCallback((view: ExplorerView) => {
    if (view === 'detail' && !selectedPhaseNumber && snapshot.roadmapPhases.length > 0) {
      setSelectedPhaseNumber(snapshot.roadmapPhases[0].number);
    }
    setCurrentView(view);
    setSidebarIndex(SIDEBAR_ITEMS.findIndex(i => i.view === view));
  }, [selectedPhaseNumber, snapshot.roadmapPhases]);

  const handleCommandSelect = useCallback((name: string) => {
    setShowCommandPalette(false);
    setFlashMessage(`Run: /sn:${name}`);
    setTimeout(() => setFlashMessage(null), 2000);
  }, []);

  useInput((input, key) => {
    // Command palette takes all input when open
    if (showCommandPalette) return;

    // Help overlay
    if (showHelp) {
      if (input === '?' || key.escape) setShowHelp(false);
      return;
    }

    // Global shortcuts: number keys, q, r, ?, :
    if (input && VIEW_KEYS[input]) {
      activateView(VIEW_KEYS[input]);
      setFocusZone('main');
      return;
    }
    if (input === 'q') { app.exit(); return; }
    if (input === 'r') {
      const newSnapshot = props.onRefresh();
      setSnapshot(newSnapshot);
      return;
    }
    if (input === '?') { setShowHelp(true); return; }
    if (input === ':') { setShowCommandPalette(true); return; }

    // Focus zone navigation
    if (key.tab) {
      setFocusZone(prev => prev === 'sidebar' ? 'main' : 'sidebar');
      return;
    }

    if (focusZone === 'sidebar') {
      if (key.upArrow) {
        setSidebarIndex(prev => Math.max(0, prev - 1));
      } else if (key.downArrow) {
        setSidebarIndex(prev => Math.min(SIDEBAR_ITEMS.length - 1, prev + 1));
      } else if (key.return || key.rightArrow) {
        activateView(SIDEBAR_ITEMS[sidebarIndex].view);
        setFocusZone('main');
      }
      return;
    }

    // Main focused: Escape/Left returns to sidebar
    if (key.escape || key.leftArrow) {
      setFocusZone('sidebar');
    }
  });

  const healthScore = snapshot.healthMetrics?.compositeScore ?? null;

  const renderActiveView = () => {
    if (showHelp) {
      return (
        <Box flexDirection="column" borderStyle="double" paddingX={1}>
          <Text bold>Keyboard Shortcuts</Text>
          <Text>1-8: Jump to view  Tab: Switch focus  q: Quit  r: Refresh</Text>
          <Text>: (colon): Open command palette  ?: Toggle help</Text>
          <Text> </Text>
          <Text bold>Sidebar</Text>
          <Text>Up/Down: Move selection  Enter/Right: Activate view</Text>
          <Text> </Text>
          <Text bold>Views</Text>
          <Text>Phases: up/dn to select, Enter for detail</Text>
          <Text>Detail: Esc to go back, up/dn to select nodes</Text>
          <Text>Tree: / to search, f to filter</Text>
          <Text>Agents: Tab to switch panels</Text>
          <Text dimColor>Press ? or Escape to close</Text>
        </Box>
      );
    }

    switch (currentView) {
      case 'home': return <HomeView snapshot={snapshot} />;
      case 'phases': return <PhaseListView snapshot={snapshot} onSelectPhase={handleSelectPhase} />;
      case 'detail': return (
        <PhaseDetailView
          phaseNumber={selectedPhaseNumber ?? 1}
          snapshot={snapshot}
          nodeDependencies={props.nodeDependencies}
          onBack={handleBack}
        />
      );
      case 'health': return <HealthView snapshot={snapshot} />;
      case 'tree': return <TreeView snapshot={snapshot} onLoadRepomap={props.onLoadRepomap} />;
      case 'activity': return <ActivityLogView onLoad={props.onLoadActivity} />;
      case 'roadmap': return <RoadmapGraphView snapshot={snapshot} />;
      case 'agents': return <AgentDashboardView onLoad={props.onLoadAgentRuns} />;
    }
  };

  return (
    <Box flexDirection="column">
      <Header
        projectName={snapshot.project?.name ?? 'SpecNode'}
        currentView={currentView}
        healthScore={healthScore}
      />

      <SidebarLayout
        sidebar={
          <Sidebar
            items={SIDEBAR_ITEMS}
            selectedIndex={sidebarIndex}
            activeView={currentView}
            focused={focusZone === 'sidebar' && !showCommandPalette}
          />
        }
      >
        <Box flexDirection="column">
          {flashMessage && (
            <Box marginBottom={1}>
              <Text color="green" bold>{flashMessage}</Text>
            </Box>
          )}
          {showCommandPalette ? (
            <CommandPalette
              skills={skills}
              onSelect={handleCommandSelect}
              onDismiss={() => setShowCommandPalette(false)}
            />
          ) : (
            renderActiveView()
          )}
        </Box>
      </SidebarLayout>

      <StatusBar currentView={currentView} focusZone={focusZone} showPalette={showCommandPalette} />
    </Box>
  );
}

export function renderExplorer(props: AppProps): Instance {
  return render(<App {...props} />);
}
