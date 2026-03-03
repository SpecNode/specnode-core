/**
 * commands.cjs — Resolve SN command names to file paths
 * Maps "sn:phase:plan" → "commands/sn/phase/4-plan.md"
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { findProjectRoot } = require('./core.cjs');

/**
 * Command registry: namespace:name → file basename
 * Numbering matches the file prefix in each namespace directory.
 */
const REGISTRY = {
  'project:new':       'project/1-new.md',
  'project:progress':  'project/2-progress.md',
  'project:settings':  'project/3-settings.md',
  'project:health':    'project/4-health.md',
  'project:map':       'project/5-map.md',

  'phase:discuss':     'phase/1-discuss.md',
  'phase:assumptions': 'phase/2-assumptions.md',
  'phase:research':    'phase/3-research.md',
  'phase:plan':        'phase/4-plan.md',
  'phase:assess-plan': 'phase/5-assess-plan.md',
  'phase:freeze-plan': 'phase/6-freeze-plan.md',
  'phase:execute':     'phase/7-execute.md',
  'phase:verify':      'phase/8-verify.md',

  'roadmap:add':       'roadmap/1-add.md',
  'roadmap:insert':    'roadmap/2-insert.md',
  'roadmap:remove':    'roadmap/3-remove.md',
  'roadmap:view':      'roadmap/4-view.md',
  'roadmap:reorder':   'roadmap/5-reorder.md',

  'milestone:new':     'milestone/1-new.md',
  'milestone:audit':   'milestone/2-audit.md',
  'milestone:plan-gaps': 'milestone/3-plan-gaps.md',
  'milestone:complete': 'milestone/4-complete.md',
  'milestone:cleanup': 'milestone/5-cleanup.md',

  'session:pause':     'session/1-pause.md',
  'session:resume':    'session/2-resume.md',
  'session:debug':     'session/3-debug.md',
  'session:quick':     'session/4-quick.md',
  'session:status':    'session/5-status.md',

  'todo:add':          'todo/1-add.md',
  'todo:check':        'todo/2-check.md',
  'todo:assess':       'todo/3-assess.md',
  'todo:remove':       'todo/4-remove.md',
  'todo:edit':         'todo/5-edit.md',

  'util:help':         'util/1-help.md',
  'util:profile':      'util/2-profile.md',
  'util:update':       'util/3-update.md',
  'util:manual':       'util/4-manual.md',
  'util:wishlist':     'util/5-wishlist.md',
  'util:tests':        'util/6-tests.md',
  'util:version':      'util/7-version.md',
};

/**
 * Resolve a command string to its absolute file path.
 * Input: "sn:phase:plan" or "phase:plan"
 * Returns: absolute path to the command .md file, or null if not found.
 */
function resolveCommand(commandStr) {
  // Strip "sn:" prefix if present
  const key = commandStr.replace(/^sn:/, '');

  const relative = REGISTRY[key];
  if (!relative) return null;

  // Find commands directory (sibling to specnode/)
  const root = findProjectRoot();
  if (!root) return null;

  const fullPath = path.join(root, 'commands', 'sn', relative);
  return fs.existsSync(fullPath) ? fullPath : null;
}

/** List all available command names */
function listCommands() {
  return Object.keys(REGISTRY).map(k => `sn:${k}`);
}

module.exports = { resolveCommand, listCommands, REGISTRY };
