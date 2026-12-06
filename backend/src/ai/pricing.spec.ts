import { estimateCost, priceFor } from './pricing';

describe('pricing', () => {
  afterEach(() => { delete process.env.MODEL_PRICING_JSON; });

  it('prices a known model from input and output tokens separately', () => {
    // gpt-4.1-mini: $0.40 in / $1.60 out per 1M tokens
    expect(estimateCost('gpt-4.1-mini', 1_000_000, 0)).toEqual({ cost: 0.4, priced: true });
    expect(estimateCost('gpt-4.1-mini', 0, 1_000_000)).toEqual({ cost: 1.6, priced: true });
    expect(estimateCost('gpt-4.1-mini', 1000, 500).cost).toBeCloseTo(0.0012, 8);
  });

  it('matches dated variants by the longest prefix, not a shorter sibling', () => {
    expect(priceFor('gpt-4.1-mini-2025-04-14')).toEqual(priceFor('gpt-4.1-mini'));
    expect(priceFor('gpt-4o-mini-2024-07-18')).toEqual(priceFor('gpt-4o-mini'));
    expect(priceFor('o3-mini-2025-01-31')).toEqual(priceFor('o3-mini'));
    expect(priceFor('models/gemini-2.5-flash')).toEqual(priceFor('gemini-2.5-flash'));
  });

  it('only matches on a "-" boundary, so gpt-4.10 is not priced as gpt-4.1', () => {
    expect(priceFor('gpt-4.10')).toBeNull();
    expect(priceFor('o30')).toBeNull();
  });

  it('reports unknown models as unpriced instead of free', () => {
    expect(estimateCost('my-local-llama', 1000, 1000)).toEqual({ cost: 0, priced: false });
  });

  it('accepts overrides and additions from MODEL_PRICING_JSON', () => {
    process.env.MODEL_PRICING_JSON = JSON.stringify({ 'gpt-4.1-mini': { input: 1, output: 2 }, 'my-model': { input: 3, output: 3 }, broken: { input: 'x' } });
    expect(estimateCost('gpt-4.1-mini', 1_000_000, 1_000_000).cost).toBe(3);
    expect(estimateCost('my-model', 1_000_000, 0).cost).toBe(3);
    expect(priceFor('broken')).toBeNull();
  });

  it('ignores malformed MODEL_PRICING_JSON', () => {
    process.env.MODEL_PRICING_JSON = '{not json';
    expect(estimateCost('gpt-4.1-mini', 1_000_000, 0).cost).toBe(0.4);
  });
});
