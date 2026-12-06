import { BadRequestException } from '@nestjs/common';
import type { AiResult } from '../ai/ai.service';
import { ExecutionsService } from './executions.service';

const agent = { id: 'a1', name: 'Agent', type: 'Research', status: 'ACTIVE', systemPrompt: 'p', model: 'gpt-4.1-mini', temperature: 0.2, tools: [] };

const aiResult = (overrides: Partial<AiResult> = {}): AiResult => ({
  output: 'A substantive answer that is long enough to count.', latency: 12, tokens: 30, promptTokens: 20, completionTokens: 10,
  cost: 0.001, priced: true, provider: 'openai', model: 'gpt-4.1-mini', simulated: false, finishReason: 'stop', steps: [], ...overrides,
});

describe('ExecutionsService', () => {
  let prisma: { execution: { create: jest.Mock; count: jest.Mock } };
  let agents: { get: jest.Mock };
  let ai: { run: jest.Mock; isLive: jest.Mock };
  let evaluation: { evaluate: jest.Mock; failed: jest.Mock };
  let service: ExecutionsService;

  beforeEach(() => {
    delete process.env.LIVE_DAILY_RUN_LIMIT;
    prisma = { execution: { create: jest.fn(({ data }) => Promise.resolve({ id: 'e1', ...data })), count: jest.fn().mockResolvedValue(0) } };
    agents = { get: jest.fn().mockResolvedValue(agent) };
    ai = { run: jest.fn().mockResolvedValue(aiResult()), isLive: jest.fn().mockReturnValue(true) };
    evaluation = {
      evaluate: jest.fn().mockResolvedValue({ quality: 'PASS', score: 100, checks: [], judge: { cost: 0.0005 }, method: 'rules+judge', simulated: false, notes: [] }),
      failed: jest.fn((message: string) => ({ quality: 'FAIL', score: 0, checks: [{ name: 'provider_completed', passed: false, detail: message }], notes: [] })),
    };
    service = new ExecutionsService(prisma as never, agents as never, ai as never, {} as never, evaluation as never);
  });

  it('stores provider, real model, split tokens, quality, and cost including the judge', async () => {
    ai.run.mockResolvedValueOnce(aiResult({ provider: 'gemini', model: 'gemini-2.5-flash' }));
    const execution = await service.run('a1', 'task');
    expect(execution).toMatchObject({
      status: 'SUCCESS', provider: 'gemini', model: 'gemini-2.5-flash', promptTokens: 20, completionTokens: 10,
      quality: 'PASS', score: 100, simulated: false,
    });
    expect(execution.cost).toBeCloseTo(0.0015, 10);
  });

  it('records a provider error as FAILED with a FAIL evaluation', async () => {
    ai.run.mockRejectedValueOnce(new Error('timeout'));
    const execution = await service.run('a1', 'task');
    expect(execution).toMatchObject({ status: 'FAILED', error: 'timeout', quality: 'FAIL', score: 0 });
    expect(evaluation.evaluate).not.toHaveBeenCalled();
  });

  it('keeps SUCCESS status but stores a FAIL quality for a bad answer', async () => {
    evaluation.evaluate.mockResolvedValueOnce({ quality: 'FAIL', score: 20, checks: [], judge: null, notes: [] });
    expect(await service.run('a1', 'task')).toMatchObject({ status: 'SUCCESS', quality: 'FAIL' });
  });

  it('refuses to run a paused agent', async () => {
    agents.get.mockResolvedValueOnce({ ...agent, status: 'PAUSED' });
    await expect(service.run('a1', 'task')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stores the display task but sends the full prompt to the model', async () => {
    await service.run('a1', 'full prompt with document', 'short task [Attachment: cv.pdf]');
    expect(ai.run.mock.calls[0][1]).toBe('full prompt with document');
    expect(prisma.execution.create.mock.calls[0][0].data.task).toBe('short task [Attachment: cv.pdf]');
  });

  describe('live budget', () => {
    it('forces simulation once the daily live-run limit is reached', async () => {
      process.env.LIVE_DAILY_RUN_LIMIT = '3';
      prisma.execution.count.mockResolvedValueOnce(3);
      evaluation.evaluate.mockResolvedValueOnce({ quality: 'PASS', score: 100, checks: [], judge: null, notes: [] });
      const execution = await service.run('a1', 'task');
      expect(ai.run.mock.calls[0][2]).toEqual({ forceSimulation: true });
      expect((execution.evaluation as { notes: string[] }).notes[0]).toMatch(/limit reached/);
    });

    it('does not count or limit when not live', async () => {
      ai.isLive.mockReturnValue(false);
      await service.run('a1', 'task');
      expect(prisma.execution.count).not.toHaveBeenCalled();
      expect(ai.run.mock.calls[0][2]).toEqual({ forceSimulation: false });
    });

    it('can be disabled with LIVE_DAILY_RUN_LIMIT=0', async () => {
      process.env.LIVE_DAILY_RUN_LIMIT = '0';
      await service.run('a1', 'task');
      expect(prisma.execution.count).not.toHaveBeenCalled();
    });
  });

  describe('smoke test', () => {
    it('passes only when the run completed and quality did not fail', async () => {
      expect((await service.test('a1', {})).passed).toBe(true);
      evaluation.evaluate.mockResolvedValueOnce({ quality: 'FAIL', score: 0, checks: [], judge: null, notes: [] });
      const failed = await service.test('a1', {});
      expect(failed.passed).toBe(false);
      expect(failed.checks.qualityOk).toBe(false);
    });

    it('passes the expected keyword through to evaluation', async () => {
      await service.test('a1', { expectedKeyword: 'ready' });
      expect(evaluation.evaluate.mock.calls[0][0].expectedKeywords).toEqual(['ready']);
    });
  });
});
