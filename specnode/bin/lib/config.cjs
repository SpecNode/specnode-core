/**
 * config.cjs — Read/write .specnode/config.json for SpecNode
 * Manages project settings and model profile configuration.
 */
'use strict';

const path = require('path');
const fs = require('fs');
const { findProjectRoot } = require('./core.cjs');

const DEFAULTS = {
  model_profile: 'balanced',
  auto_commit: true,
  plan_verification: true,
  research_before_planning: true,
  parallel_agents: true,
  summary_complexity: 'standard',
};

const ALLOWED = {
  model_profile: ['quality', 'balanced', 'budget'],
  summary_complexity: ['minimal', 'standard', 'complex'],
};

/** Read config.json, returning defaults for missing keys */
function readConfig(projectRoot) {
  const root = projectRoot || findProjectRoot();
  if (!root) return { ...DEFAULTS };

  const configPath = path.join(root, '.specnode', 'config.json');
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return { ...DEFAULTS, ...parsed };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Write config.json with validation */
function writeConfig(updates, projectRoot) {
  const root = projectRoot || findProjectRoot();
  if (!root) throw new Error('No SN project found. Run sn:project:new first.');

  const current = readConfig(root);
  const merged = { ...current };

  for (const [key, value] of Object.entries(updates)) {
    if (!(key in DEFAULTS)) continue; // ignore unknown keys
    if (ALLOWED[key] && !ALLOWED[key].includes(value)) {
      throw new Error(`Invalid value "${value}" for ${key}. Allowed: ${ALLOWED[key].join(', ')}`);
    }
    if (typeof DEFAULTS[key] === 'boolean' && typeof value !== 'boolean') {
      throw new Error(`Setting "${key}" must be a boolean`);
    }
    merged[key] = value;
  }

  const configPath = path.join(root, '.specnode', 'config.json');
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(merged, null, 2) + '\n', 'utf-8');
  return merged;
}

/** Get the active model profile name */
function getProfile(projectRoot) {
  return readConfig(projectRoot).model_profile;
}

module.exports = { readConfig, writeConfig, getProfile, DEFAULTS, ALLOWED };
