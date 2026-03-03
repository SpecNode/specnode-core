/**
 * core.cjs — Shared utilities for SpecNode runtime
 * All other bin/lib modules depend on this.
 */
'use strict';

const fs = require('fs');
const path = require('path');

/** Find project root by walking up from cwd looking for .planning/ or .specnode/ */
function findProjectRoot(startDir = process.cwd()) {
  let dir = path.resolve(startDir);
  while (dir !== path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.planning')) || fs.existsSync(path.join(dir, '.specnode'))) {
      return dir;
    }
    dir = path.dirname(dir);
  }
  return null;
}

/** Read a file, return null if it doesn't exist */
function readFileOrNull(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

/** Write file, creating parent directories if needed */
function writeFileSync(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf-8');
}

/** Parse YAML-style frontmatter from markdown. Returns { meta, body }. */
function parseFrontmatter(content) {
  const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return { meta: {}, body: content };

  const meta = {};
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    // Strip surrounding quotes
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    meta[key] = val;
  }
  return { meta, body: match[2] };
}

/** Generate a slug from text: lowercase, hyphen-separated, max 40 chars */
function slugify(text, maxLen = 40) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

/** Validate phase number: integer or decimal (e.g., 5, 5.1) */
function isValidPhaseNumber(input) {
  return /^\d+(\.\d+)?$/.test(String(input));
}

/** Get ISO date string YYYY-MM-DD */
function today() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = {
  findProjectRoot,
  readFileOrNull,
  writeFileSync,
  parseFrontmatter,
  slugify,
  isValidPhaseNumber,
  today,
};
