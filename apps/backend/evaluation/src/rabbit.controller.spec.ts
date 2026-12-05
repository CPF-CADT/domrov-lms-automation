import { RabbitController } from './rabbit.controller';
import { QueryFailedError } from 'typeorm';

function context(redelivered = false) {
  const channel = { ack: jest.fn(), nack: jest.fn() };
  return { getChannelRef: () => channel, getMessage: () => ({ properties: { headers: {} }, fields: { redelivered } }) } as any;
}

const request = { evaluationId: 'e1', submissionId: 's1', userId: 'u1', language: 'python', assignmentTitle: 'A', instruction: 'I', maxScore: 100, rubric: [], files: [] };

describe('RabbitController delivery handling', () => {
  it('acknowledges an accepted evaluation request', async () => {
    const evaluations = { request: jest.fn().mockResolvedValue({}), process: jest.fn() };
    const rmq = context();
    await new RabbitController(evaluations as any).requested({ messageId: 'm1', payload: request }, rmq);
    expect(evaluations.request).toHaveBeenCalledWith(request);
    expect(rmq.getChannelRef().ack).toHaveBeenCalledWith(rmq.getMessage());
    expect(rmq.getChannelRef().nack).not.toHaveBeenCalled();
  });

  it('requeues failed intake but does not requeue failed jobs', async () => {
    const evaluations = { request: jest.fn().mockRejectedValue(new Error('temporary')), process: jest.fn().mockRejectedValue(new Error('failed')) };
    const controller = new RabbitController(evaluations as any);
    const intake = context();
    await controller.requested(request, intake);
    expect(intake.getChannelRef().nack).toHaveBeenCalledWith(intake.getMessage(), false, true);
    const job = context();
    await controller.job(request, job);
    expect(job.getChannelRef().nack).toHaveBeenCalledWith(job.getMessage(), false, false);
  });

  it('dead-letters redelivered or invalid-database intake instead of looping', async () => {
    const transient = new RabbitController({ request: jest.fn().mockRejectedValue(new Error('temporary')) } as any);
    const redelivered = context(true);
    await transient.requested(request, redelivered);
    expect(redelivered.getChannelRef().nack).toHaveBeenCalledWith(redelivered.getMessage(), false, false);

    const invalidUserId = new QueryFailedError('INSERT INTO evaluations', [], Object.assign(new Error('invalid uuid'), { code: '22P02' }));
    const invalid = new RabbitController({ request: jest.fn().mockRejectedValue(invalidUserId) } as any);
    const firstDelivery = context();
    await invalid.requested(request, firstDelivery);
    expect(firstDelivery.getChannelRef().nack).toHaveBeenCalledWith(firstDelivery.getMessage(), false, false);
  });
});
