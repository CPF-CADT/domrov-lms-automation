import { ConflictException } from '@nestjs/common';
import { of } from 'rxjs';
import { EvaluationService } from './evaluation.service';
import { Evaluation } from './evaluation.entity';

const request = { evaluationId: 'evaluation-1', submissionId: 'submission-1', userId: 'student-1', language: 'python', assignmentTitle: 'Loops', instruction: 'Write a loop', maxScore: 10, rubric: [], files: [{ path: 'main.py', content: 'print(1)' }] };

function createService(options: { paymentEnabled?: boolean; monthlyLimit?: string } = {}) {
  const repository = { findOneBy: jest.fn(), create: jest.fn((value) => value), save: jest.fn(async (value) => value), find: jest.fn(), query: jest.fn() };
  const quotas = { findOneBy: jest.fn() };
  const dataSource = { transaction: jest.fn() };
  const events = { emit: jest.fn(() => of(undefined)) };
  const payment = { send: jest.fn(() => of({ reservationId: 'reservation-1' })) };
  const ollama = { evaluate: jest.fn() };
  const config = { get: jest.fn((key: string) => key === 'EVALUATION_PAYMENT_MODE' ? (options.paymentEnabled ? 'enabled' : 'disabled') : options.monthlyLimit ?? '10') };
  return { service: new EvaluationService(repository as any, quotas as any, dataSource as any, events as any, payment as any, ollama as any, config as any), repository, quotas, dataSource, events, payment, ollama };
}

describe('EvaluationService', () => {
  it('returns an existing request without enqueueing a duplicate job', async () => {
    const { service, repository, events } = createService();
    const existing = { ...request, status: 'queued' };
    repository.findOneBy.mockResolvedValue(existing);

    await expect(service.request(request)).resolves.toBe(existing);
    expect(repository.save).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('persists a new request before publishing its idempotent job envelope', async () => {
    const { service, repository, events } = createService();
    repository.findOneBy.mockResolvedValue(null);

    await service.request(request);
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'queued', attempts: 0, billingUserId: 'student-1' }));
    expect(events.emit).toHaveBeenCalledWith('evaluation.job', expect.objectContaining({ data: expect.objectContaining({ eventType: 'evaluation.job', idempotencyKey: 'evaluation.job:evaluation-1' }) }));
  });

  it('completes a claimed job and accounts for the free allowance', async () => {
    const { service, repository, dataSource, events, ollama } = createService();
    const record = { ...request, billingUserId: request.userId, status: 'queued', attempts: 0 } as unknown as Evaluation;
    const quota = { userId: request.userId, period: new Date().toISOString().slice(0, 7), used: 0, reserved: 0 };
    const claim = { findOne: jest.fn().mockResolvedValue(record), save: jest.fn(async (value) => value) };
    const reserve = { query: jest.fn(), findOne: jest.fn().mockResolvedValue(quota), save: jest.fn(async (value) => value) };
    const finish = { findOne: jest.fn().mockResolvedValue(quota), save: jest.fn(async (value) => value) };
    dataSource.transaction
      .mockImplementationOnce(async (callback) => callback(claim))
      .mockImplementationOnce(async (callback) => callback(reserve))
      .mockImplementationOnce(async (callback) => callback(finish));
    ollama.evaluate.mockResolvedValue({ score: 9, feedback: 'Correct', model: 'local', promptTokens: 3, completionTokens: 4 });

    await service.process(request.evaluationId!, request);
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed', score: 9, feedback: 'Correct' }));
    expect(quota).toMatchObject({ used: 1, reserved: 0 });
    expect(events.emit).toHaveBeenLastCalledWith('evaluation.completed', expect.objectContaining({ data: expect.objectContaining({ eventType: 'evaluation.completed', payload: expect.objectContaining({ evaluationId: request.evaluationId, status: 'completed' }) }) }));
  });

  it('marks a claimed job failed and publishes a failure event when evaluation fails', async () => {
    const { service, repository, dataSource, events, ollama } = createService();
    const record = { ...request, billingUserId: request.userId, status: 'queued', attempts: 0 } as unknown as Evaluation;
    const quota = { userId: request.userId, period: new Date().toISOString().slice(0, 7), used: 0, reserved: 0 };
    const claim = { findOne: jest.fn().mockResolvedValue(record), save: jest.fn(async (value) => value) };
    const reserve = { query: jest.fn(), findOne: jest.fn().mockResolvedValue(quota), save: jest.fn(async (value) => value) };
    const release = { findOne: jest.fn().mockResolvedValue(quota), save: jest.fn(async (value) => value) };
    dataSource.transaction
      .mockImplementationOnce(async (callback) => callback(claim))
      .mockImplementationOnce(async (callback) => callback(reserve))
      .mockImplementationOnce(async (callback) => callback(release));
    ollama.evaluate.mockRejectedValue(new Error('provider unavailable'));

    await service.process(request.evaluationId!, request);
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', errorCode: 'provider unavailable' }));
    expect(quota).toMatchObject({ used: 0, reserved: 0 });
    expect(events.emit).toHaveBeenLastCalledWith('evaluation.failed', expect.objectContaining({ data: expect.objectContaining({ eventType: 'evaluation.failed' }) }));
  });

  it('reports quota safely and rejects disabled free evaluations', async () => {
    const { service, quotas } = createService({ monthlyLimit: '0' });
    quotas.findOneBy.mockResolvedValue({ used: 2, reserved: 1 });
    await expect(service.freeQuota('student-1')).resolves.toMatchObject({ limit: 0, used: 2, reserved: 1, remaining: 0 });
    await expect((service as any).reserveFreeEvaluation('student-1')).rejects.toBeInstanceOf(ConflictException);
  });
});
