import { AuthEventsPublisher, AUTH_EVENTS_CLIENT } from '../src/messaging/rabbitmq';
import { of } from 'rxjs';
import { withLogContext } from '../src/logging';

describe('Auth RabbitMQ integration', () => {
  it('publishes an idempotent user event envelope', async () => {
    const emit = jest.fn().mockReturnValue(of(undefined));
    const publisher = new AuthEventsPublisher({ emit } as any);
    const correlationId = '3f2b8c1e-5a4d-4e9b-9c7a-1d2e3f4a5b6c';
    await withLogContext({ correlation_id: correlationId }, () => publisher.publish('user.created', { userId: 7, email: 'user@example.com' }, '7'));
    expect(emit).toHaveBeenCalledWith('user.created', expect.objectContaining({ eventType: 'user.created', correlationId, idempotencyKey: 'user-event:7:user.created' }));
    expect(AUTH_EVENTS_CLIENT).toBe('AUTH_EVENTS_CLIENT');
  });
});
