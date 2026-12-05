import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { OllamaEvaluationService } from './ollama-evaluation.service';

const input = {
  assignmentTitle: 'Loops', instruction: 'Write a loop', language: 'python', maxScore: 10,
  rubric: [{ definition: 'Correct result', totalScore: 10 }], files: [{ path: 'main.py', content: 'print(1)' }],
};

describe('OllamaEvaluationService', () => {
  const config = { get: jest.fn((key: string) => ({ OLLAMA_BASE_URL: 'http://ollama.test/', OLLAMA_MODEL: 'test-model', OLLAMA_TIMEOUT_MS: '1000' }[key])) } as unknown as ConfigService;
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it('sends a structured prompt and returns a validated provider response', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ model: 'provider-model', message: { content: JSON.stringify({ score: 8, feedback: 'Good use of a loop.' }) }, prompt_eval_count: 12, eval_count: 18 }) }) as any;
    const service = new OllamaEvaluationService(config);

    await expect(service.evaluate(input)).resolves.toEqual({ score: 8, feedback: 'Good use of a loop.', model: 'provider-model', promptTokens: 12, completionTokens: 18 });
    expect(global.fetch).toHaveBeenCalledWith('http://ollama.test/api/chat', expect.objectContaining({ method: 'POST', headers: { 'content-type': 'application/json' } }));
  });

  it.each([
    [{ ok: false, status: 503, json: jest.fn() }],
    [{ ok: true, status: 200, json: async () => ({ message: { content: JSON.stringify({ score: 11, feedback: 'Too high' }) } }) }],
  ])('does not trust an unavailable or invalid provider response', async (response) => {
    global.fetch = jest.fn().mockResolvedValue(response) as any;
    await expect(new OllamaEvaluationService(config).evaluate(input)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
