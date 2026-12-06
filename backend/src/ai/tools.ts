/**
 * Built-in tools agents can call during a run.
 *
 * Every tool is pure and side-effect free (no network, no file system, no database),
 * so they are safe to expose on a public demo. Each call is recorded as a step on the execution.
 */

export type ToolDefinition = {
  name: string;
  description: string;
  parameters: { type: 'object'; properties: Record<string, { type: string; description: string }>; required: string[] };
  execute: (args: Record<string, unknown>) => unknown;
};

export type ToolStep = {
  tool: string;
  input: Record<string, unknown>;
  output?: unknown;
  error?: string;
  latencyMs: number;
  round: number;
};

const MAX_EXPRESSION_LENGTH = 200;
const MAX_TEXT_LENGTH = 100_000;

/** Safe arithmetic evaluator (recursive descent). Never uses eval/Function. */
export function calculate(expression: string): number {
  if (typeof expression !== 'string' || !expression.trim()) throw new Error('expression is required');
  if (expression.length > MAX_EXPRESSION_LENGTH) throw new Error(`expression must be at most ${MAX_EXPRESSION_LENGTH} characters`);
  const src = expression.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/');
  let pos = 0;

  const peek = () => src[pos];
  const expect = (ch: string) => {
    if (src[pos] !== ch) throw new Error(`Expected "${ch}" at position ${pos + 1}`);
    pos++;
  };

  const parseNumber = (): number => {
    const match = /^(\d+(\.\d+)?|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(pos));
    if (!match) throw new Error(`Unexpected ${peek() === undefined ? 'end of expression' : `"${peek()}"`} at position ${pos + 1}`);
    pos += match[0].length;
    return Number(match[0]);
  };

  const parsePrimary = (): number => {
    if (peek() === '(') {
      pos++;
      const value = parseExpression();
      expect(')');
      return value;
    }
    const fn = /^(sqrt|abs|round|floor|ceil)\(/.exec(src.slice(pos));
    if (fn) {
      pos += fn[1].length + 1;
      const value = parseExpression();
      expect(')');
      return Math[fn[1] as 'sqrt' | 'abs' | 'round' | 'floor' | 'ceil'](value);
    }
    return parseNumber();
  };

  const parseUnary = (): number => {
    if (peek() === '-') { pos++; return -parseUnary(); }
    if (peek() === '+') { pos++; return parseUnary(); }
    return parsePower();
  };

  const parsePower = (): number => {
    let base = parsePrimary();
    if (peek() === '%' && !/^[\d.(]/.test(src[pos + 1] ?? '')) { pos++; base = base / 100; }
    if (peek() === '^') { pos++; return base ** parseUnary(); }
    return base;
  };

  const parseTerm = (): number => {
    let value = parseUnary();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = src[pos++];
      const right = parseUnary();
      if ((op === '/' || op === '%') && right === 0) throw new Error('Division by zero');
      value = op === '*' ? value * right : op === '/' ? value / right : value % right;
    }
    return value;
  };

  const parseExpression = (): number => {
    let value = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = src[pos++];
      const right = parseTerm();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  };

  const result = parseExpression();
  if (pos !== src.length) throw new Error(`Unexpected "${src[pos]}" at position ${pos + 1}`);
  if (!Number.isFinite(result)) throw new Error('Result is not a finite number');
  return Math.round(result * 1e10) / 1e10;
}

export function currentDatetime(timezone?: string) {
  const timeZone = timezone?.trim() || 'UTC';
  const now = new Date();
  let local: string;
  try {
    local = new Intl.DateTimeFormat('en-US', { timeZone, dateStyle: 'full', timeStyle: 'long' }).format(now);
  } catch {
    throw new Error(`Unknown timezone "${timeZone}". Use an IANA name such as "Europe/London".`);
  }
  return { iso: now.toISOString(), timezone: timeZone, local };
}

const STOPWORDS = new Set('the and for that with this from have will your you are was were been their they them then than into about which would there could should these those other while where when what what also more most such only over under some each must very just like make made does done being here able ours yours'.split(' '));

export function textStatistics(text: string) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('text is required');
  const body = text.slice(0, MAX_TEXT_LENGTH);
  const words = body.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
  const sentences = body.split(/[.!?]+(?=\s|$)/).filter((s) => s.trim()).length;
  const paragraphs = body.split(/\n\s*\n/).filter((p) => p.trim()).length;
  const counts = new Map<string, number>();
  for (const word of words) {
    const w = word.toLowerCase();
    if (w.length < 4 || STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const topKeywords = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([word, count]) => ({ word, count }));
  return {
    characters: body.length,
    words: words.length,
    sentences,
    paragraphs,
    averageWordsPerSentence: sentences ? Math.round((words.length / sentences) * 10) / 10 : 0,
    readingTimeMinutes: Math.max(1, Math.round(words.length / 230)),
    topKeywords,
    truncated: text.length > MAX_TEXT_LENGTH,
  };
}

export const TOOLS: ToolDefinition[] = [
  {
    name: 'calculator',
    description: 'Evaluate an arithmetic expression exactly. Supports + - * / % ^, parentheses, and sqrt/abs/round/floor/ceil. Use it for any calculation instead of doing math in your head.',
    parameters: { type: 'object', properties: { expression: { type: 'string', description: 'Expression to evaluate, e.g. "(1200 * 0.15) + 40"' } }, required: ['expression'] },
    execute: (args) => ({ result: calculate(typeof args.expression === 'string' ? args.expression : '') }),
  },
  {
    name: 'get_current_datetime',
    description: 'Get the current date and time. Use it whenever the answer depends on today\'s date (deadlines, ages, durations, timelines).',
    parameters: { type: 'object', properties: { timezone: { type: 'string', description: 'Optional IANA timezone, e.g. "America/New_York". Defaults to UTC.' } }, required: [] },
    execute: (args) => currentDatetime(typeof args.timezone === 'string' ? args.timezone : undefined),
  },
  {
    name: 'text_statistics',
    description: 'Count words, sentences, and paragraphs in a text, estimate reading time, and list its most frequent keywords. Use it to check length limits or summarize what a document emphasizes.',
    parameters: { type: 'object', properties: { text: { type: 'string', description: 'The text to analyze' } }, required: ['text'] },
    execute: (args) => textStatistics(typeof args.text === 'string' ? args.text : ''),
  },
];

export const TOOL_NAMES = TOOLS.map((tool) => tool.name);

export function toolsFor(names: string[] | null | undefined): ToolDefinition[] {
  const wanted = new Set(names ?? []);
  return TOOLS.filter((tool) => wanted.has(tool.name));
}

/** Runs one tool call and records it as a step. Tool errors are returned to the model, never thrown. */
export function runTool(name: string, input: Record<string, unknown>, round: number, available: ToolDefinition[]): ToolStep {
  const started = Date.now();
  const tool = available.find((t) => t.name === name);
  if (!tool) return { tool: name, input, error: `Tool "${name}" is not enabled for this agent`, latencyMs: 0, round };
  try {
    return { tool: name, input, output: tool.execute(input), latencyMs: Date.now() - started, round };
  } catch (error) {
    return { tool: name, input, error: error instanceof Error ? error.message : 'Tool failed', latencyMs: Date.now() - started, round };
  }
}

/** The payload sent back to the model for a step. */
export function stepResult(step: ToolStep) {
  return step.error ? { error: step.error } : step.output;
}

/** Parses a tool-call argument string from a model; malformed JSON becomes an empty object. */
export function parseToolArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
