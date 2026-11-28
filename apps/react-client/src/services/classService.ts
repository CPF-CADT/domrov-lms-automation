import axiosInstance from '@/lib/axiosInstance';
import type { MessageResponse } from '@/types/api';
import type {
    ClassResponseDto,
    GetMyClassesResponseDto,
    CreateClassDto,
    UpdateClassDto,
    JoinClassByCodeDto,
    JoinClassByTokenDto,
    JoinClassResponseDto,
    InviteMembersDto,
    TransferOwnershipDto,
    LeaderboardItemDto,
} from '@/types/class';

/**
 * Create a new class
 */
export async function createClass(data: CreateClassDto): Promise<ClassResponseDto> {
    const response = (await axiosInstance.post('/class', data)).data;
    return response.data;
}

/**
 * Get all classes for current user
 */
export async function getMyClasses(): Promise<GetMyClassesResponseDto[]> {
    const response = (await axiosInstance.get('/class/my-classes')).data;
    return Array.isArray(response?.data) ? response.data : [];
}

/**
 * Update class information
 */
export async function updateClass(classId: string, data: UpdateClassDto): Promise<ClassResponseDto> {
    const response = (await axiosInstance.patch(`/class/${classId}`, data)).data;
    return response.data;
}

/**
 * Delete a class
 */
export async function deleteClass(classId: string): Promise<MessageResponse> {
    const response = (await axiosInstance.delete(`/class/${classId}`)).data;
    return response;
}

export async function leaveClass(classId: string): Promise<MessageResponse> {
    const response = (await axiosInstance.delete(`/class/${classId}/leave`)).data;
    return response.data ?? response;
}

/**
 * Join a class using join code
 */
export async function joinClassByCode(data: JoinClassByCodeDto): Promise<JoinClassResponseDto> {
    const response = (await axiosInstance.post('/class/join/code', data)).data;
    return response.data;
}

/**
 * Join a class using join token
 */
export async function joinClassByToken(data: JoinClassByTokenDto): Promise<JoinClassResponseDto> {
    const response = (await axiosInstance.get('/class/join/link', { params: data })).data;
    return response.data;
}

/**
 * Get all students in a class
 */
export async function getClassStudents(classId: string): Promise<unknown> {
    // Roster membership changes immediately after a student joins. Avoid a
    // browser/proxy 304 with an empty body hiding the newly joined student.
    const response = (await axiosInstance.get(`/class/${classId}/students`, {
        params: { _ts: Date.now() },
        headers: { 'Cache-Control': 'no-cache' },
    })).data;
    return Array.isArray(response?.data) ? response.data : [];
}

/**
 * Invite members to class
 */
export async function inviteMembers(classId: string, data: InviteMembersDto): Promise<MessageResponse> {
    const response = (await axiosInstance.post(`/class/${classId}/invite`, data)).data;
    return response;
}

/**
 * Remove member from class
 */
export async function removeMember(classId: string, userId: number): Promise<MessageResponse> {
    const response = (await axiosInstance.delete(`/class/${classId}/student/${userId}`)).data;
    return response;
}

/**
 * Transfer class ownership
 */
export async function transferOwnership(classId: string, data: TransferOwnershipDto): Promise<MessageResponse> {
    const response = (await axiosInstance.post(`/class/${classId}/transfer-ownership`, data)).data;
    return response;
}

/**
 * Get class leaderboard
 */
export async function getLeaderboard(classId: string): Promise<LeaderboardItemDto[]> {
    const response = (await axiosInstance.get(`/class/${classId}/leaderboard`)).data;
    return response.data;
}

const classService = {
    createClass,
    getMyClasses,
    updateClass,
    deleteClass,
    leaveClass,
    joinClassByCode,
    joinClassByToken,
    getClassStudents,
    inviteMembers,
    removeMember,
    transferOwnership,
    getLeaderboard,
};

export default classService;
