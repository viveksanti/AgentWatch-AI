import { TOOLS, calculate, currentDatetime, parseToolArgs, runTool, textStatistics, toolsFor } from './tools';

describe('calculator', () => {
  it.each([
    ['1 + 2 * 3', 7],
    ['(1 + 2) * 3', 9],
    ['2 ^ 3 ^ 2', 512],
    ['-2 ^ 2', -4],
    ['10 / 4', 2.5],
    ['10 % 3', 1],
    ['200 * 15%', 30],
    ['sqrt(16) + abs(-3)', 7],
    ['0.1 + 0.2', 0.3],
    ['1.5e3 / 3', 500],
    ['12 × 3 ÷ 4', 9],
  ])('%s = %s', (expression, expected) => {
    expect(calculate(expression)).toBe(expected);
  });

  it.each([
    ['process.exit(1)'],
    ['constructor.constructor("return 1")()'],
    ['1 +'],
    ['(1 + 2'],
    ['1 / 0'],
    [''],
    ['2 ^ 9999'],
  ])('rejects %p', (expression) => {
    expect(() => calculate(expression)).toThrow();
  });

  it('rejects overly long input', () => {
    expect(() => calculate('1+'.repeat(150) + '1')).toThrow(/at most/);
  });
});

describe('currentDatetime', () => {
  it('defaults to UTC', () => {
    const result = currentDatetime();
    expect(result.timezone).toBe('UTC');
    expect(Number.isNaN(Date.parse(result.iso))).toBe(false);
  });

  it('accepts an IANA timezone and rejects an unknown one', () => {
    expect(currentDatetime('Asia/Kolkata').timezone).toBe('Asia/Kolkata');
    expect(() => currentDatetime('Mars/Olympus')).toThrow(/Unknown timezone/);
  });
});

describe('textStatistics', () => {
  it('counts words, sentences, paragraphs and keywords', () => {
    const stats = textStatistics('TypeScript services scale. TypeScript helps teams!\n\nPostgres stores data.');
    expect(stats.words).toBe(9);
    expect(stats.sentences).toBe(3);
    expect(stats.paragraphs).toBe(2);
    expect(stats.topKeywords[0]).toEqual({ word: 'typescript', count: 2 });
  });

  it('requires text', () => {
    expect(() => textStatistics('   ')).toThrow();
  });
});

describe('tool registry', () => {
  it('exposes JSON-schema definitions for every tool', () => {
    for (const tool of TOOLS) {
      expect(tool.parameters.type).toBe('object');
      expect(tool.description.length).toBeGreaterThan(20);
    }
  });

  it('only returns tools that are enabled', () => {
    expect(toolsFor(['calculator', 'nope']).map((t) => t.name)).toEqual(['calculator']);
    expect(toolsFor(null)).toEqual([]);
  });

  it('records results and errors as steps without throwing', () => {
    const tools = toolsFor(['calculator']);
    expect(runTool('calculator', { expression: '6*7' }, 1, tools)).toMatchObject({ tool: 'calculator', output: { result: 42 }, round: 1 });
    expect(runTool('calculator', { expression: '6*' }, 1, tools).error).toBeDefined();
    expect(runTool('text_statistics', { text: 'x' }, 2, tools).error).toMatch(/not enabled/);
  });

  it('parses tool arguments defensively', () => {
    expect(parseToolArgs('{"expression":"1+1"}')).toEqual({ expression: '1+1' });
    expect(parseToolArgs({ a: 1 })).toEqual({ a: 1 });
    expect(parseToolArgs('not json')).toEqual({});
    expect(parseToolArgs('[1,2]')).toEqual({});
    expect(parseToolArgs(undefined)).toEqual({});
  });
});
