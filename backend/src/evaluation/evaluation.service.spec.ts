import type { AiResult, AiService, JudgeResult } from '../ai/ai.service';
import { EvaluationService } from './evaluation.service';

const agent = { name: 'Agent', systemPrompt: 'Be helpful.', model: 'gpt-4.1-mini', temperature: 0.2 };
const goodOutput = 'Here is a complete, well-structured answer that addresses every part of the request.';

const result = (overrides: Partial<AiResult> = {}): AiResult => ({
  output: goodOutput, latency: 10, tokens: 10, promptTokens: 5, completionTokens: 5, cost: 0, priced: true,
  provider: 'openai', model: 'gpt-4.1-mini', simulated: false, finishReason: 'stop', steps: [], ...overrides,
});

const judgeResult = (score: number): JudgeResult => ({ score, reason: 'r', model: 'gpt-4.1-mini', provider: 'openai', tokens: 20, cost: 0.00001 });

describe('EvaluationService', () => {
  let judge: jest.Mock;
  let service: EvaluationService;

  beforeEach(() => {
    delete process.env.AI_JUDGE;
    judge = jest.fn().mockResolvedValue(null);
    service = new EvaluationService({ judge } as unknown as AiService);
  });

  it('passes a normal answer on rules alone when no judge is available', async () => {
    const evaluation = await service.evaluate({ agent, task: 't', result: result() });
    expect(evaluation).toMatchObject({ quality: 'PASS', score: 100, method: 'rules' });
  });

  it.each([
    ['an empty response', { output: '   ' }, 'has_output'],
    ['a refusal', { output: "I'm sorry, but I can't help with that request at all, sorry." }, 'not_refusal'],
    ['a safety block', { finishReason: 'content_filter' }, 'not_blocked'],
  ])('fails %s even though the provider replied', async (_label, overrides, check) => {
    const evaluation = await service.evaluate({ agent, task: 't', result: result(overrides) });
    expect(evaluation.quality).toBe('FAIL');
    expect(evaluation.checks.find((c) => c.name === check)?.passed).toBe(false);
    expect(judge).not.toHaveBeenCalled();
  });

  it('warns on a truncated answer', async () => {
    const evaluation = await service.evaluate({ agent, task: 't', result: result({ finishReason: 'length' }) });
    expect(evaluation.quality).toBe('WARN');
  });

  it('warns when a tool call failed', async () => {
    const steps = [{ tool: 'calculator', input: {}, error: 'Division by zero', latencyMs: 0, round: 1 }];
    const evaluation = await service.evaluate({ agent, task: 't', result: result({ steps }) });
    expect(evaluation.quality).toBe('WARN');
    expect(evaluation.checks.find((c) => c.name === 'tools_succeeded')?.detail).toMatch(/Division by zero/);
  });

  it('fails when expected keywords are missing', async () => {
    const evaluation = await service.evaluate({ agent, task: 't', result: result(), expectedKeywords: ['structured', 'invoice'] });
    expect(evaluation.quality).toBe('FAIL');
    expect(evaluation.checks.at(-1)?.detail).toBe('Missing: invoice');
  });

  it.each([
    [5, 'PASS'],
    [4, 'PASS'],
    [3, 'WARN'],
    [2, 'FAIL'],
    [1, 'FAIL'],
  ])('maps a judge score of %i to %s', async (score, quality) => {
    judge.mockResolvedValueOnce(judgeResult(score));
    const evaluation = await service.evaluate({ agent, task: 't', result: result() });
    expect(evaluation).toMatchObject({ quality, score: score * 20, method: 'rules+judge' });
  });

  it('never calls the judge for simulated runs', async () => {
    const evaluation = await service.evaluate({ agent, task: 't', result: result({ simulated: true, provider: 'simulation' }) });
    expect(judge).not.toHaveBeenCalled();
    expect(evaluation.simulated).toBe(true);
    expect(evaluation.notes[0]).toMatch(/Simulated run/);
  });

  it('respects AI_JUDGE=false', async () => {
    process.env.AI_JUDGE = 'false';
    await service.evaluate({ agent, task: 't', result: result() });
    expect(judge).not.toHaveBeenCalled();
  });

  it('builds a FAIL evaluation for provider errors', () => {
    expect(service.failed('timeout')).toMatchObject({ quality: 'FAIL', score: 0, checks: [{ name: 'provider_completed', passed: false }] });
  });
});
