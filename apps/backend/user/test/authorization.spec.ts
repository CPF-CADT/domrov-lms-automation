import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { AdminRoleGuard, SuperAdminRoleGuard } from '../src/admin/admin-role.guard';
import { SystemRole } from '../src/entities/user.entity';

function context(request: any) {
  return { switchToHttp: () => ({ getRequest: () => request }) } as any;
}

describe('HTTP authorization boundaries', () => {
  const jwt = { verifyAsync: jest.fn() } as unknown as JwtService;
  const config = { getOrThrow: jest.fn().mockReturnValue('test-secret') } as any;
  const guard = new JwtAuthGuard(jwt, config);

  beforeEach(() => jest.clearAllMocks());

  it('rejects missing and forged bearer tokens without attaching a user', async () => {
    const missing = { headers: {} };
    await expect(guard.canActivate(context(missing))).rejects.toBeInstanceOf(UnauthorizedException);

    (jwt.verifyAsync as jest.Mock).mockRejectedValue(new Error('forged'));
    const forged = { headers: { authorization: 'Bearer forged-token' } };
    await expect(guard.canActivate(context(forged))).rejects.toBeInstanceOf(UnauthorizedException);
    expect(forged).not.toHaveProperty('user');
  });

  it('attaches the verified JWT principal only after successful validation', async () => {
    (jwt.verifyAsync as jest.Mock).mockResolvedValue({ sub: 7, role: SystemRole.ADMIN });
    const request: any = { headers: { authorization: 'Bearer valid-token' } };
    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(request.user).toEqual({ sub: 7, role: SystemRole.ADMIN });
  });

  it('enforces admin and super-admin permission boundaries', () => {
    const admin = new AdminRoleGuard();
    const superAdmin = new SuperAdminRoleGuard();
    expect(() => admin.canActivate(context({}))).toThrow(UnauthorizedException);
    expect(() => admin.canActivate(context({ user: { role: SystemRole.SUPPORT } }))).toThrow(ForbiddenException);
    expect(admin.canActivate(context({ user: { role: SystemRole.ADMIN } }))).toBe(true);
    expect(() => superAdmin.canActivate(context({ user: { role: SystemRole.ADMIN } }))).toThrow(ForbiddenException);
    expect(superAdmin.canActivate(context({ user: { role: SystemRole.SUPER_ADMIN } }))).toBe(true);
  });
});
