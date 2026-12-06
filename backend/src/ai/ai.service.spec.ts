import axios from 'axios';
import { AiService, AgentConfig, MAX_TOOL_ROUNDS } from './ai.service';

const mockCreate = jest.fn();
jest.mock('openai', () => ({ __esModule: true, default: jest.fn().mockImplementation(() => ({ chat: { completions: { create: mockCreate } } })) }));
jest.mock('axios');
const mockedPost = axios.post as jest.Mock;

const agent: AgentConfig = { name: 'Research Scout', type: 'Research', systemPrompt: 'You are a research analyst.', model: 'gpt-4.1-mini', temperature: 0.2, tools: ['calculator'] };

const completion = (message: Record<string, unknown>, finish = 'stop', usage = { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 }) => ({
  choices: [{ message: { content: null, ...message }, finish_reason: finish }],
  usage,
});

const ENV_KEYS = ['OPENAI_API_KEY', 'GEMINI_API_KEY', 'AI_SIMULATION', 'GEMINI_MODEL', 'AI_JUDGE_MODEL'];

describe('AiService', () => {
  let service: AiService;
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) { saved[key] = process.env[key]; delete process.env[key]; }
    service = new AiService();
    mockCreate.mockReset();
    mockedPost.mockReset();
  });
  afterEach(() => {
    for (const key of ENV_KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  });

  describe('simulation', () => {
    it('is used when no key is configured, and is flagged as simulated', async () => {
      const result = await service.run(agent, 'Compare RAG and fine-tuning');
      expect(result).toMatchObject({ provider: 'simulation', simulated: true, model: 'gpt-4.1-mini' });
      expect(result.output).toContain('SIMULATED RESEARCH BRIEF');
      expect(result.promptTokens).toBeGreaterThan(0);
      expect(result.tokens).toBe(result.promptTokens + result.completionTokens);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('estimates what the run would cost on the configured model', async () => {
      const result = await service.run(agent, 'Hello');
      expect(result.priced).toBe(true);
      expect(result.cost).toBeGreaterThan(0);
    });

    it('really executes enabled tools and records the steps', async () => {
      const result = await service.run(agent, 'What is 1,200 * 0.15 + 40 for the budget?');
      expect(result.steps).toHaveLength(1);
      expect(result.steps[0]).toMatchObject({ tool: 'calculator', output: { result: 220 } });
      expect(result.output).toContain('Tool results');
    });

    it('does not treat dates or ranges as arithmetic', async () => {
      const result = await service.run(agent, 'Released 2024-01-15 for teams of 20-200 people');
      expect(result.steps).toHaveLength(0);
    });

    it('is forced when the caller asks (e.g. budget exhausted) even with a key', async () => {
      process.env.OPENAI_API_KEY = 'sk-test';
      const result = await service.run(agent, 'Hi', { forceSimulation: true });
      expect(result.provider).toBe('simulation');
      expect(mockCreate).not.toHaveBeenCalled();
    });
  });

  describe('OpenAI', () => {
    beforeEach(() => { process.env.OPENAI_API_KEY = 'sk-test'; });

    it('returns a live answer with split tokens and a computed cost', async () => {
      mockCreate.mockResolvedValueOnce(completion({ content: 'Answer' }, 'stop', { prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500 }));
      const result = await service.run({ ...agent, tools: [] }, 'Question');
      expect(result).toMatchObject({ output: 'Answer', provider: 'openai', simulated: false, promptTokens: 1000, completionTokens: 500, tokens: 1500, finishReason: 'stop', steps: [] });
      expect(result.cost).toBeCloseTo((1000 * 0.4 + 500 * 1.6) / 1e6, 10);
      expect(mockCreate.mock.calls[0][0].tools).toBeUndefined();
    });

    it('runs the tool loop: calls the tool, feeds the result back, and sums usage', async () => {
      mockCreate
        .mockResolvedValueOnce(completion({ tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'calculator', arguments: '{"expression":"6*7"}' } }] }, 'tool_calls'))
        .mockResolvedValueOnce(completion({ content: 'The answer is 42.' }));

      const result = await service.run(agent, 'What is 6 times 7?');

      expect(result.output).toBe('The answer is 42.');
      expect(result.steps).toEqual([expect.objectContaining({ tool: 'calculator', input: { expression: '6*7' }, output: { result: 42 }, round: 1 })]);
      expect(result.tokens).toBe(300);
      const second = mockCreate.mock.calls[1][0];
      expect(second.tools[0].function.name).toBe('calculator');
      expect(second.messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'call_1', content: '{"result":42}' });
    });

    it('returns tool errors to the model instead of failing the run', async () => {
      mockCreate
        .mockResolvedValueOnce(completion({ tool_calls: [{ id: 'c', type: 'function', function: { name: 'calculator', arguments: '{"expression":"1/0"}' } }] }, 'tool_calls'))
        .mockResolvedValueOnce(completion({ content: 'Cannot divide by zero.' }));
      const result = await service.run(agent, 'x');
      expect(result.steps[0].error).toMatch(/Division by zero/);
      expect(JSON.parse(mockCreate.mock.calls[1][0].messages.at(-1).content)).toEqual({ error: 'Division by zero' });
    });

    it('stops after MAX_TOOL_ROUNDS and forces a final answer', async () => {
      const toolCall = completion({ tool_calls: [{ id: 'c', type: 'function', function: { name: 'calculator', arguments: '{"expression":"1+1"}' } }] }, 'tool_calls');
      mockCreate.mockResolvedValue(toolCall);
      await service.run(agent, 'loop forever');
      expect(mockCreate).toHaveBeenCalledTimes(MAX_TOOL_ROUNDS);
      expect(mockCreate.mock.calls[MAX_TOOL_ROUNDS - 1][0].tool_choice).toBe('none');
    });

    it('reports truncation via finishReason', async () => {
      mockCreate.mockResolvedValueOnce(completion({ content: 'Partial' }, 'length'));
      expect((await service.run(agent, 'x')).finishReason).toBe('length');
    });

    it('throws when OpenAI fails and there is no fallback', async () => {
      mockCreate.mockRejectedValueOnce(new Error('rate limited'));
      await expect(service.run(agent, 'x')).rejects.toThrow('rate limited');
    });
  });

  describe('Gemini fallback', () => {
    beforeEach(() => {
      process.env.OPENAI_API_KEY = 'sk-test';
      process.env.GEMINI_API_KEY = 'g-test';
    });

    it('records the Gemini model that actually answered, not the agent model', async () => {
      mockCreate.mockRejectedValueOnce(new Error('down'));
      mockedPost.mockResolvedValueOnce({ data: { candidates: [{ content: { parts: [{ text: 'From Gemini' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 5, totalTokenCount: 20 } } });
      const result = await service.run({ ...agent, tools: [] }, 'x');
      expect(result).toMatchObject({ output: 'From Gemini', provider: 'gemini', model: 'gemini-2.5-flash', promptTokens: 10, completionTokens: 10, tokens: 20 });
    });

    it('runs Gemini function calls through the same tools', async () => {
      delete process.env.OPENAI_API_KEY;
      mockedPost
        .mockResolvedValueOnce({ data: { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'calculator', args: { expression: '2+2' } } }] } }] } })
        .mockResolvedValueOnce({ data: { candidates: [{ content: { parts: [{ text: 'It is 4.' }] }, finishReason: 'STOP' }] } });
      const result = await service.run(agent, 'x');
      expect(result.output).toBe('It is 4.');
      expect(result.steps[0]).toMatchObject({ tool: 'calculator', output: { result: 4 } });
      const second = mockedPost.mock.calls[1][1];
      expect(second.contents.at(-1)).toEqual({ role: 'user', parts: [{ functionResponse: { name: 'calculator', response: { result: 4 } } }] });
    });
  });

  describe('judge', () => {
    it('returns null in simulation', async () => {
      expect(await service.judge(agent, 't', 'o')).toBeNull();
    });

    it('parses a score and reason', async () => {
      process.env.OPENAI_API_KEY = 'sk-test';
      mockCreate.mockResolvedValueOnce(completion({ content: '{"score": 4, "reason": "Mostly complete."}' }));
      expect(await service.judge(agent, 't', 'o')).toMatchObject({ score: 4, reason: 'Mostly complete.', provider: 'openai' });
    });

    it.each([['not json'], ['{"score": 9}'], ['{"reason": "no score"}']])('rejects an invalid grade %p', async (content) => {
      process.env.OPENAI_API_KEY = 'sk-test';
      mockCreate.mockResolvedValueOnce(completion({ content }));
      expect(await service.judge(agent, 't', 'o')).toBeNull();
    });

    it('falls back to Gemini when OpenAI fails, like normal runs do', async () => {
      process.env.OPENAI_API_KEY = 'sk-test';
      process.env.GEMINI_API_KEY = 'g-test';
      mockCreate.mockRejectedValueOnce(new Error('429 no credits'));
      mockedPost.mockResolvedValueOnce({ data: { candidates: [{ content: { parts: [{ text: '{"score":5,"reason":"Correct."}' }] } }] } });
      expect(await service.judge(agent, 't', 'o')).toMatchObject({ score: 5, provider: 'gemini', model: 'gemini-2.5-flash' });
    });

    it('returns null instead of throwing when the provider fails', async () => {
      process.env.OPENAI_API_KEY = 'sk-test';
      mockCreate.mockRejectedValueOnce(new Error('boom'));
      expect(await service.judge(agent, 't', 'o')).toBeNull();
    });
  });
});
