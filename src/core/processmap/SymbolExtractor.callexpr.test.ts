import { describe, it, expect } from 'vitest';
import { extractCallExpressions } from '../mapper/SymbolExtractor.js';

describe('extractCallExpressions', () => {
  it('extracts app.get() calls', () => {
    const source = `
const app = express();
app.get('/users', getUsers);
app.post('/users', createUser);
`;
    const calls = extractCallExpressions('test.ts', source);
    const getCalls = calls.filter(c => c.method === 'get');
    expect(getCalls.length).toBe(1);
    expect(getCalls[0].object).toBe('app');
    expect(getCalls[0].args[0]).toBe("'/users'");
  });

  it('extracts emitter.on() calls', () => {
    const source = `
emitter.on('data', handleData);
emitter.once('end', handleEnd);
`;
    const calls = extractCallExpressions('test.ts', source);
    const onCalls = calls.filter(c => c.method === 'on');
    expect(onCalls.length).toBe(1);
    expect(onCalls[0].args[0]).toBe("'data'");
  });

  it('extracts chained calls', () => {
    const source = `
router.route('/api').get(handler);
`;
    const calls = extractCallExpressions('test.ts', source);
    expect(calls.length).toBeGreaterThan(0);
  });

  it('extracts arrow function args as <function>', () => {
    const source = `
app.get('/test', () => { return 'ok'; });
`;
    const calls = extractCallExpressions('test.ts', source);
    const getCalls = calls.filter(c => c.method === 'get');
    expect(getCalls.length).toBe(1);
    expect(getCalls[0].args).toContain('<function>');
  });

  it('handles empty source', () => {
    const calls = extractCallExpressions('test.ts', '');
    expect(calls).toEqual([]);
  });

  it('returns correct line numbers', () => {
    const source = `
const a = 1;
const b = 2;
app.get('/test', handler);
`;
    const calls = extractCallExpressions('test.ts', source);
    const getCalls = calls.filter(c => c.method === 'get');
    expect(getCalls[0].line).toBe(4);
  });

  it('extracts app.use() calls', () => {
    const source = `
app.use(cors());
app.use('/api', router);
`;
    const calls = extractCallExpressions('test.ts', source);
    const useCalls = calls.filter(c => c.method === 'use');
    expect(useCalls.length).toBe(2);
  });

  it('extracts cron.schedule() calls', () => {
    const source = `
cron.schedule('* * * * *', task);
`;
    const calls = extractCallExpressions('test.ts', source);
    const cronCalls = calls.filter(c => c.method === 'schedule');
    expect(cronCalls.length).toBe(1);
  });
});
