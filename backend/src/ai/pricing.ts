/**
 * Token pricing used to estimate the cost of each execution.
 *
 * Prices are USD per 1M tokens (input / output), taken from the providers' public
 * list prices. They change over time: override or extend them without a code change
 * by setting MODEL_PRICING_JSON, e.g.
 *   MODEL_PRICING_JSON='{"gpt-4.1-mini":{"input":0.4,"output":1.6}}'
 */
export type ModelPrice = { input: number; output: number };

const DEFAULT_PRICING: Record<string, ModelPrice> = {
  // OpenAI
  'gpt-5': { input: 1.25, output: 10 },
  'gpt-5-mini': { input: 0.25, output: 2 },
  'gpt-5-nano': { input: 0.05, output: 0.4 },
  'gpt-4.1': { input: 2, output: 8 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6 },
  'gpt-4.1-nano': { input: 0.1, output: 0.4 },
  'gpt-4o': { input: 2.5, output: 10 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'o3': { input: 2, output: 8 },
  'o3-mini': { input: 1.1, output: 4.4 },
  'o4-mini': { input: 1.1, output: 4.4 },
  // Google Gemini (paid tier, text input, prompts up to 200k tokens)
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-3-flash-preview': { input: 0.5, output: 3 },
  'gemini-2.5-pro': { input: 1.25, output: 10 },
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },
  'gemini-2.5-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-2.0-flash': { input: 0.1, output: 0.4 },
};

function pricingTable(): Record<string, ModelPrice> {
  const raw = process.env.MODEL_PRICING_JSON;
  if (!raw) return DEFAULT_PRICING;
  try {
    const parsed = JSON.parse(raw) as Record<string, ModelPrice>;
    const valid = Object.fromEntries(
      Object.entries(parsed).filter(
        ([, p]) => p && Number.isFinite(p.input) && Number.isFinite(p.output) && p.input >= 0 && p.output >= 0,
      ),
    );
    return { ...DEFAULT_PRICING, ...valid };
  } catch {
    return DEFAULT_PRICING;
  }
}

/** Finds the price for a model id, matching dated variants (gpt-4.1-mini-2025-04-14) by longest prefix. */
export function priceFor(model: string): ModelPrice | null {
  const table = pricingTable();
  const id = model.toLowerCase().replace(/^models\//, '');
  if (table[id]) return table[id];
  const match = Object.keys(table)
    .filter((key) => id.startsWith(`${key}-`))
    .sort((a, b) => b.length - a.length)[0];
  return match ? table[match] : null;
}

/** Estimated USD cost of one call. Returns priced=false when the model has no known price. */
export function estimateCost(model: string, promptTokens: number, completionTokens: number) {
  const price = priceFor(model);
  if (!price) return { cost: 0, priced: false };
  const cost = (promptTokens * price.input + completionTokens * price.output) / 1_000_000;
  return { cost: Math.round(cost * 1e8) / 1e8, priced: true };
}
