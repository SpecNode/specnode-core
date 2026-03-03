/**
 * state.cjs — Read/write .planning/STATE.md for SpecNode
 * Manages phase execution state, checkpoints, and progress tracking.
 */
'use strict';

const path = require('path');
const { findProjectRoot, readFileOrNull, writeFileSync, parseFrontmatter, today } = require('./core.cjs');

/** Read STATE.md and return parsed state object */
function readState(projectRoot) {
  const root = projectRoot || findProjectRoot();
  if (!root) return null;

  const content = readFileOrNull(path.join(root, '.planning', 'STATE.md'));
  if (!content) return null;

  const { meta, body } = parseFrontmatter(content);
  return {
    currentPhase: meta['current-phase'] || null,
    phaseStatus: meta['phase-status'] || null,
    lastWave: meta['last-wave'] || null,
    lastUpdated: meta['last-updated'] || null,
    milestone: meta['milestone'] || null,
    body,
  };
}

/** Update STATE.md with new values (merges with existing) */
function updateState(updates, projectRoot) {
  const root = projectRoot || findProjectRoot();
  if (!root) throw new Error('No SN project found. Run sn:project:new first.');

  const statePath = path.join(root, '.planning', 'STATE.md');
  const existing = readState(root) || {};

  const merged = {
    'current-phase': updates.currentPhase ?? existing.currentPhase ?? '',
    'phase-status': updates.phaseStatus ?? existing.phaseStatus ?? 'idle',
    'last-wave': updates.lastWave ?? existing.lastWave ?? '0',
    'last-updated': today(),
    'milestone': updates.milestone ?? existing.milestone ?? 'v1.0',
  };

  const frontmatter = Object.entries(merged)
    .map(([k, v]) => `${k}: "${v}"`)
    .join('\n');

  const body = updates.body ?? existing.body ?? '';
  const content = `---\n${frontmatter}\n---\n${body}`;

  writeFileSync(statePath, content);
  return merged;
}

/** Record a wave checkpoint in STATE.md */
function checkpoint(phaseNumber, waveNumber, taskStatuses, projectRoot) {
  const root = projectRoot || findProjectRoot();
  if (!root) throw new Error('No SN project found.');

  const state = readState(root) || {};
  const entry = `\n## Checkpoint: Wave ${waveNumber} (${today()})\n` +
    taskStatuses.map(t => `- ${t.id}: ${t.status}`).join('\n') + '\n';

  updateState({
    currentPhase: String(phaseNumber),
    phaseStatus: 'executing',
    lastWave: String(waveNumber),
    body: (state.body || '') + entry,
  }, root);
}

module.exports = { readState, updateState, checkpoint };
