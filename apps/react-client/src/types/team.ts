import type { UserResponseDto } from './user';

export interface Team {
  id: number;
  leader_id: number;
  class_id: string;
  name: string;
  max_members: number;
  join_code: string;
  coverImageUrl?: string;
}

// API DTOs
export interface CreateTeamDto {
  name: string;
  maxMembers: number;
  classId: string;
  coverImageUrl?: string;
}

export interface CreateTeamItemDto {
  name: string;
  maxMembers: number;
  leaderId?: number;
  memberIds?: number[];
}

export interface CreateManyTeamsDto {
  classId: string;
  teams: CreateTeamItemDto[];
}

export interface TeamResponseDto {
  id: number;
  name: string;
  joinCode: string;
  maxMembers: number;
  leader: UserResponseDto | null;
  members?: UserResponseDto[];
  coverImageUrl?: string;
}

export interface JoinTeamDto {
  joinCode: string;
}

export interface InviteTeamByEmailDto {
  email: string;
}

export interface JoinTeamByTokenDto {
  token: string;
}

export interface JoinTeamResponseDto {
  message: string;
  teamId: number;
}

export interface CreateManyTeamsResponseDto {
  message: string;
  teams: TeamResponseDto[];
}
