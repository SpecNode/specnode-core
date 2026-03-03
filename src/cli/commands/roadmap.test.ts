import { describe, it, expect } from 'vitest';
import { normalizeDependencyLines } from './roadmap.js';

describe('sn roadmap migrate normalization', () => {
  it('normalizes v2.1 format (colon outside bold, Phase prefix)', () => {
    const input = `### Phase 1: Test Feature\n**Goal:** Test goal\n**Depends on**: Phase 6, Phase 4\n## Next`;
    const result = normalizeDependencyLines(input);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].after).toBe('**Depends on:** 4, 6');
  });

  it('normalizes v2.2 format (Phase prefix only)', () => {
    const input = `### Phase 1: Test Feature\n**Goal:** Test goal\n**Depends on:** Phase 4, Phase 11\n## Next`;
    const result = normalizeDependencyLines(input);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].after).toBe('**Depends on:** 4, 11');
  });

  it('leaves v2.3 format unchanged', () => {
    const input = `### Phase 1: Test Feature\n**Goal:** Test goal\n**Depends on:** 27, 28\n## Next`;
    const result = normalizeDependencyLines(input);
    expect(result.changes).toHaveLength(0);
  });

  it('normalizes None variants', () => {
    const input = `### Phase 1: Test Feature\n**Goal:** Test goal\n**Depends on:** none\n## Next`;
    const result = normalizeDependencyLines(input);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].after).toBe('**Depends on:** None');
  });

  it('converts baseline references to None', () => {
    const input = `### Phase 1: Test Feature\n**Goal:** Test goal\n**Depends on:** v2.2 shipped\n## Next`;
    const result = normalizeDependencyLines(input);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].after).toBe('**Depends on:** None');
  });

  it('is idempotent', () => {
    const input = `### Phase 1: Test Feature\n**Goal:** Test goal\n**Depends on**: Phase 6, Phase 4\n## Next`;
    const first = normalizeDependencyLines(input);
    const second = normalizeDependencyLines(first.content);
    expect(second.changes).toHaveLength(0);
    expect(second.content).toBe(first.content);
  });
});

describe('sn roadmap migrate insertion', () => {
  it('inserts missing Depends on field after Goal line', () => {
    const input = `### Phase 1: Test Feature\n**Goal:** something\n## Next Section`;
    const result = normalizeDependencyLines(input);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].before).toBe('(missing)');
    expect(result.changes[0].after).toBe('**Depends on:** None');
    expect(result.content).toContain('**Depends on:** None');
  });
});
