import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { AdminEvaluationGuard, HttpController } from './http.controller';

describe('HttpController access control', () => {
  const evaluations = {
    health: jest.fn(), list: jest.fn(), find: jest.fn(), freeQuota: jest.fn(),
  };
  const controller = new HttpController(evaluations as any);

  beforeEach(() => jest.clearAllMocks());

  it('does not expose an evaluation owned by another user', async () => {
    evaluations.find.mockResolvedValue({ evaluationId: 'e1', userId: 'other-user' });
    await expect(controller.get('e1', { user: { sub: 'user-1' } })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns a caller-owned evaluation', async () => {
    const record = { evaluationId: 'e1', userId: 'user-1', status: 'completed' };
    evaluations.find.mockResolvedValue(record);
    await expect(controller.get('e1', { user: { sub: 'user-1' } })).resolves.toEqual(expect.objectContaining({ evaluationId: 'e1', status: 'completed' }));
    await expect(controller.get('e1', { user: { sub: 'user-1' } })).resolves.not.toHaveProperty('userId');
  });

  it('requires an authenticated subject for quota and evaluation reads', () => {
    expect(() => controller.quota({})).toThrow(UnauthorizedException);
  });

  it('allows only administrator roles at the admin boundary', () => {
    const guard = new AdminEvaluationGuard();
    const context = (user: unknown) => ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as any;
    expect(() => guard.canActivate(context(undefined))).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(context({ role: 'student' }))).toThrow(ForbiddenException);
    expect(guard.canActivate(context({ role: 'SuperAdmin' }))).toBe(true);
  });
});
