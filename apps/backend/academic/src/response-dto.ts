import { UserProfile } from './user-service.client';

export class UserProfileResponseDto implements UserProfile {
  userId!: string;
  id?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  profilePictureUrl?: string;
}

export class StudentResponseDto extends UserProfileResponseDto {
  classId!: string;
  status!: string;
  role!: string;
  createdAt?: Date;
}

export class ClassResponseDto {
  id!: string;
  name!: string;
  description?: string;
  coverImageUrl?: string;
  ownerId!: string;
  owner?: UserProfileResponseDto;
  joinCode!: string;
  memberCount!: number;
  role?: string;
}

export class AssignmentTrackingResponseDto {
  submissionId!: string;
  userId!: string;
  studentId!: string;
  name!: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  profilePictureUrl?: string;
  status!: string;
  score?: number;
  feedback?: string;
}
