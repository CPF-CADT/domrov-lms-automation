export class UserProfileResponseDto {
  userId!: number;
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

export class JoinClassResponseDto {
  classId!: string;
  className!: string;
  joinedAt!: Date;
}

export class AssignmentTrackingResponseDto {
  submissionId!: string;
  userId!: number;
  studentId!: number;
  name!: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  profilePictureUrl?: string;
  status!: string;
  score?: number;
  feedback?: string;
}
