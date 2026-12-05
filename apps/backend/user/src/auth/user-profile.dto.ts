import { User } from '../entities/user.entity';

/**
 * The only user representation returned to other services by profile lookups.
 * Keep credentials, sessions, OTPs, and persistence-specific relations out of
 * this DTO.
 */
export class UserProfileResponseDto {
  id!: number;
  email!: string;
  firstName!: string;
  lastName!: string;
  gender?: string;
  dob?: Date;
  phoneNumber?: string;
  profilePictureUrl?: string;
  isVerified!: boolean;
  isTwoFactorEnable!: boolean;
  status!: User['status'];
  role!: User['role'];
  created_at!: Date;
  updated_at!: Date;

  static fromUser(user: User): UserProfileResponseDto {
    return Object.assign(new UserProfileResponseDto(), {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      gender: user.gender,
      dob: user.dob,
      phoneNumber: user.phoneNumber,
      profilePictureUrl: user.profilePictureUrl,
      isVerified: user.isVerified,
      isTwoFactorEnable: user.isTwoFactorEnable,
      status: user.status,
      role: user.role,
      created_at: user.created_at,
      updated_at: user.updated_at,
    });
  }
}
