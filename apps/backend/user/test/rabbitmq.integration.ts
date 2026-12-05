import { AuthEventsPublisher } from '../src/messaging/rabbitmq';
import { of } from 'rxjs';

const amqp = require('amqplib') as typeof import('amqplib');
const rabbitUrl = process.env.RABBITMQ_INTEGRATION_URL;

describe('User service RabbitMQ broker integration', () => {
  const queue = `user.integration.${process.pid}.${Date.now()}`;
  let connection: import('amqplib').ChannelModel;
  let channel: import('amqplib').Channel;

  beforeAll(async () => {
    if (!rabbitUrl) throw new Error('RABBITMQ_INTEGRATION_URL is required for the broker integration suite');
    connection = await amqp.connect(rabbitUrl!);
    channel = await connection.createChannel();
    await channel.assertExchange('domrov.events', 'topic', { durable: true });
    await channel.assertExchange('domrov.commands', 'topic', { durable: true });
    await channel.assertQueue(queue, { exclusive: true, autoDelete: true });
    await channel.bindQueue(queue, 'domrov.events', 'user.created');
    for (const [name, exchange, routingKey] of [
      ['domrov.evaluation.events', 'domrov.events', 'evaluation.requested'],
      ['domrov.evaluation.worker', 'domrov.events', 'evaluation.job'],
      ['domrov.code.execution.worker', 'domrov.events', 'code.execution.requested'],
      ['domrov.academic.evaluation.completed', 'domrov.events', 'evaluation.completed'],
      ['domrov.academic.evaluation.completed', 'domrov.events', 'evaluation.failed'],
      ['domrov.payment.commands', 'domrov.commands', 'credit.*'],
      ['domrov.auth.notifications', 'domrov.events', 'notification.requested'],
    ]) {
      await channel.assertQueue(name, { durable: true });
      await channel.bindQueue(name, exchange, routingKey);
      await channel.purgeQueue(name);
    }
  });

  afterAll(async () => {
    await channel?.close();
    await connection?.close();
  });

  it('publishes a user.created envelope that another service can consume', async () => {
    const brokerClient = {
      emit: (routingKey: string, envelope: unknown) => {
        channel.publish('domrov.events', routingKey, Buffer.from(JSON.stringify(envelope)), { persistent: true });
        return of(undefined);
      },
    };
    await new AuthEventsPublisher(brokerClient as any).publish('user.created', { userId: 42, email: 'integration@example.test' }, '42');
    const message = await channel.get(queue, { noAck: false });

    if (message === false) throw new Error('user.created was not delivered to the integration consumer');
    const envelope = JSON.parse(message.content.toString());
    expect(envelope).toMatchObject({
      eventType: 'user.created',
      producer: 'user',
      schemaVersion: 1,
      idempotencyKey: 'user-event:42:user.created',
      payload: { userId: 42, email: 'integration@example.test' },
    });
    expect(envelope.correlationId).toMatch(/^[0-9a-f-]{36}$/i);
    channel.ack(message);
  });

  it.each([
    ['domrov.events', 'evaluation.requested', 'domrov.evaluation.events'],
    ['domrov.events', 'evaluation.job', 'domrov.evaluation.worker'],
    ['domrov.events', 'evaluation.completed', 'domrov.academic.evaluation.completed'],
    ['domrov.events', 'evaluation.failed', 'domrov.academic.evaluation.completed'],
    ['domrov.events', 'code.execution.requested', 'domrov.code.execution.worker'],
    ['domrov.commands', 'credit.reserve', 'domrov.payment.commands'],
    ['domrov.commands', 'credit.commit', 'domrov.payment.commands'],
    ['domrov.commands', 'credit.release', 'domrov.payment.commands'],
    ['domrov.events', 'notification.requested', 'domrov.auth.notifications'],
  ])('routes %s:%s to %s through the live broker', async (exchange, routingKey, destination) => {
    const envelope = { messageId: `test-${routingKey}`, correlationId: '11111111-1111-4111-8111-111111111111', idempotencyKey: `test:${routingKey}`, eventType: routingKey, schemaVersion: 1, producer: 'rabbitmq-integration-test', occurredAt: new Date().toISOString(), payload: { test: true } };
    channel.publish(exchange, routingKey, Buffer.from(JSON.stringify(envelope)), { persistent: true, contentType: 'application/json' });
    let message = await channel.get(destination, { noAck: false });
    for (let attempt = 0; message === false && attempt < 20; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 25));
      message = await channel.get(destination, { noAck: false });
    }
    if (message === false) throw new Error(`${routingKey} was not delivered to ${destination}`);
    expect(message.properties.deliveryMode).toBe(2);
    expect(JSON.parse(message.content.toString())).toMatchObject(envelope);
    channel.ack(message);
  });
});
