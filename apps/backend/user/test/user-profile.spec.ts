import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AuthService } from '../src/auth/auth.service';
import { User } from '../src/entities/user.entity';
import { UserEmailOtp } from '../src/entities/user-email-otp.entity';
import { UserRefreshToken } from '../src/entities/user-refresh-token.entity';
import { OAuthAccount } from '../src/entities/oauth-account.entity';
import { MailerService } from '../src/mailer/mailer.service';
import { ConfigService } from '@nestjs/config';
import { AuthEventsPublisher } from '../src/messaging/rabbitmq';

describe('User profile lookups', () => {
  const user = {
    id: 7,
    email: 'user@example.com',
    firstName: 'Sok',
    lastName: 'Dara',
    password: 'must-not-leak',
    refreshToken: 'must-not-leak',
    otp: 'must-not-leak',
    isVerified: true,
    isTwoFactorEnable: false,
    status: 'ACTIVE',
    role: 'User',
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
  } as User;

  async function createService(users: Record<string, jest.Mock>) {
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: users },
        { provide: getRepositoryToken(UserRefreshToken), useValue: {} },
        { provide: getRepositoryToken(UserEmailOtp), useValue: {} },
        { provide: getRepositoryToken(OAuthAccount), useValue: {} },
        { provide: 'ACCESS_JWT_SERVICE', useValue: {} },
        { provide: 'REFRESH_JWT_SERVICE', useValue: {} },
        { provide: ConfigService, useValue: {} },
        { provide: MailerService, useValue: {} },
        { provide: AuthEventsPublisher, useValue: {} },
      ],
    }).compile();
    return module.get(AuthService);
  }

  it('returns a single safe profile without credentials or persistence extras', async () => {
    const service = await createService({ findOne: jest.fn().mockResolvedValue(user) });

    const result = await service.userProfile(7);

    expect(result).toMatchObject({ id: 7, email: user.email, firstName: 'Sok', lastName: 'Dara' });
    expect(result).not.toHaveProperty('password');
    expect(result).not.toHaveProperty('refreshToken');
    expect(result).not.toHaveProperty('otp');
  });

  it('returns profiles in stable id order and omits unsafe fields', async () => {
    const users = { find: jest.fn().mockResolvedValue([user, { ...user, id: 8 }]) };
    const service = await createService(users);

    const result = await service.userProfiles([8, 7]);

    expect(result.map((profile) => profile.id)).toEqual([7, 8]);
    expect(result.every((profile) => !('password' in profile))).toBe(true);
    expect(users.find).toHaveBeenCalledWith(expect.objectContaining({ where: expect.anything() }));
  });

  it('returns not found for an unknown single profile', async () => {
    const service = await createService({ findOne: jest.fn().mockResolvedValue(undefined) });

    await expect(service.userProfile(99)).rejects.toBeInstanceOf(NotFoundException);
  });
});
