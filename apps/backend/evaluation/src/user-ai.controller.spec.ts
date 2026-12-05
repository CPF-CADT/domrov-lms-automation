import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UserAiController } from './user-ai.controller';

describe('UserAiController security', () => {
  const keys = { create: jest.fn((value) => value), save: jest.fn(async value => ({ id: 1, ...value })), find: jest.fn(), findOne: jest.fn(), remove: jest.fn() };
  const controller = new UserAiController(keys as any);

  beforeEach(() => jest.clearAllMocks());

  it('never returns an API key after creation', async () => {
    const result = await controller.create({ user: { sub: 'user-1' } }, { provider: 'openai', model: 'gpt', apiKey: 'secret', label: 'primary' });
    expect(result).not.toHaveProperty('apiKey');
    expect(keys.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-1', apiKey: 'secret', isActive: true }));
  });

  it('rejects an invalid credential payload', async () => {
    await expect(controller.create({ user: { sub: 'user-1' } }, { provider: '', model: '', apiKey: '', label: '' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uses user ownership in detail lookups to prevent IDOR', async () => {
    keys.findOne.mockResolvedValue(null);
    await expect(controller.get({ user: { sub: 'user-1' } }, 99)).rejects.toBeInstanceOf(NotFoundException);
    expect(keys.findOne).toHaveBeenCalledWith({ where: { id: 99, userId: 'user-1' } });
  });
});
