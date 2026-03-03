import { describe, it, expect } from 'vitest';
import { filterSkills } from './CommandPalette.js';
import type { SkillEntry } from '../types.js';

const SAMPLE_SKILLS: SkillEntry[] = [
  { name: 'phase-plan', description: 'Create detailed phase plan' },
  { name: 'phase-execute', description: 'Execute phase plans' },
  { name: 'project-new', description: 'Initialize a new project' },
  { name: 'todo-add', description: 'Add a new todo item' },
  { name: 'milestone-complete', description: 'Archive completed milestone' },
];

describe('filterSkills', () => {
  it('returns all skills when query is empty', () => {
    expect(filterSkills(SAMPLE_SKILLS, '')).toHaveLength(5);
  });

  it('filters by name match', () => {
    const result = filterSkills(SAMPLE_SKILLS, 'phase');
    expect(result).toHaveLength(2);
    expect(result.map(s => s.name)).toEqual(['phase-plan', 'phase-execute']);
  });

  it('filters by description match', () => {
    const result = filterSkills(SAMPLE_SKILLS, 'initialize');
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('project-new');
  });

  it('is case-insensitive', () => {
    const result = filterSkills(SAMPLE_SKILLS, 'TODO');
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('todo-add');
  });

  it('returns empty array when nothing matches', () => {
    const result = filterSkills(SAMPLE_SKILLS, 'zzzzz');
    expect(result).toEqual([]);
  });

  it('matches partial substrings', () => {
    const result = filterSkills(SAMPLE_SKILLS, 'mile');
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('milestone-complete');
  });
});
