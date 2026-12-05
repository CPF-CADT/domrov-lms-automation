import { toEvaluationQueuedResponse, toEvaluationResponse } from './response.dto';

describe('Evaluation HTTP response DTOs', () => {
  it('returns an asynchronous evaluation id and stable queued status', () => {
    expect(toEvaluationQueuedResponse({ evaluationId: 'e1' })).toEqual({ evaluationId: 'e1', status: 'queued' });
  });

  it('omits billing identity and worker internals from user responses', () => {
    const result = toEvaluationResponse({ evaluationId: 'e1', submissionId: 's1', userId: 'u1', billingUserId: 'billing-u1', language: 'python', status: 'completed', score: '9', attempts: 2, provider: 'ollama', model: 'local', promptTokens: 10, completionTokens: 4 } as any);
    expect(result).toEqual(expect.objectContaining({ evaluationId: 'e1', submissionId: 's1', language: 'python', status: 'completed', score: 9 }));
    expect(result).not.toHaveProperty('userId');
    expect(result).not.toHaveProperty('billingUserId');
    expect(result).not.toHaveProperty('apiKey');
    expect(result).not.toHaveProperty('promptTokens');
  });
});
