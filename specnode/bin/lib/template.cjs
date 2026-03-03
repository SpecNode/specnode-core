/**
 * template.cjs — Stamp markdown artifacts from SN templates
 * Substitutes variables and writes output documents.
 */
'use strict';

const path = require('path');
const { findProjectRoot, readFileOrNull, writeFileSync, slugify, today } = require('./core.cjs');

/**
 * Built-in variable resolvers.
 * Variables use {NAME} syntax in templates.
 */
function buildVariables(overrides = {}) {
  return {
    '{DATE}': today(),
    '{YYYY-MM-DD}': today(),
    '{YEAR}': new Date().getFullYear().toString(),
    ...overrides,
  };
}

/**
 * Load a template from specnode/templates/ and substitute variables.
 *
 * @param {string} templateName - e.g., "phase-prompt" (without .md)
 * @param {object} variables - key/value pairs for substitution, e.g., { '{N}': '5', '{SLUG}': 'auth-system' }
 * @returns {string} The processed template content
 */
function stampTemplate(templateName, variables = {}) {
  const root = findProjectRoot();
  if (!root) throw new Error('No SN project found.');

  const templatePath = path.join(root, 'specnode', 'templates', `${templateName}.md`);
  const content = readFileOrNull(templatePath);
  if (!content) throw new Error(`Template not found: ${templateName}.md`);

  const allVars = buildVariables(variables);
  let result = content;
  for (const [key, value] of Object.entries(allVars)) {
    result = result.split(key).join(value);
  }
  return result;
}

/**
 * Stamp a template and write it to a destination path.
 *
 * @param {string} templateName - template basename without .md
 * @param {string} destPath - absolute output path
 * @param {object} variables - substitution variables
 */
function stampAndWrite(templateName, destPath, variables = {}) {
  const content = stampTemplate(templateName, variables);
  writeFileSync(destPath, content);
  return destPath;
}

/**
 * Create a phase directory scaffold with standard files.
 *
 * @param {string|number} phaseNumber - e.g., 5 or 5.1
 * @param {string} phaseTitle - e.g., "Implement Auth System"
 * @param {string} projectRoot - optional project root override
 */
function scaffoldPhaseDir(phaseNumber, phaseTitle, projectRoot) {
  const root = projectRoot || findProjectRoot();
  if (!root) throw new Error('No SN project found.');

  const slug = slugify(phaseTitle);
  const dirName = `${phaseNumber}-${slug}`;
  const phaseDir = path.join(root, '.planning', 'phases', dirName);

  const vars = {
    '{N}': String(phaseNumber),
    '{SLUG}': slug,
    '{PHASE_TITLE}': phaseTitle,
  };

  // Create directory (files are written by agents during execution)
  require('fs').mkdirSync(phaseDir, { recursive: true });

  return { phaseDir, slug, dirName, vars };
}

module.exports = { stampTemplate, stampAndWrite, scaffoldPhaseDir, buildVariables };
