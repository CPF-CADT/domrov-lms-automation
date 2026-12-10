import axiosInstance from '@/lib/axiosInstance';

import type {
    SubmissionStatusItemDto,
    ApproveSubmissionResponseDto,
    MySubmissionResponseDto,
    SubmissionViewerResponseDto,
    TeamRosterItemDto,
    IndividualRosterItemDto,
    AssessmentStatsResponseDto,
    EvaluationResponseDto,
    AddFeedbackResponseDto,
    UpdateFeedbackResponseDto,
    FeedbackItemDto,
    GradeSubmissionDTO,
} from '@/types/submission';

function unwrapSubmissionResponse(value: unknown): MySubmissionResponseDto {
    let current = value;
    for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth += 1) {
        const record = current as Record<string, unknown>;
        if (record.id || record.submissionId) return record as unknown as MySubmissionResponseDto;
        if ('data' in record) { current = record.data; continue; }
        if ('submission' in record) { current = record.submission; continue; }
        break;
    }
    return (current ?? {}) as MySubmissionResponseDto;
}

/**
 * Get my submission status for all assessments in a class (Student)
 */
export async function getMySubmissionStatusInClass(classId: string | number): Promise<SubmissionStatusItemDto[]> {
    const response = (await axiosInstance.get(`/submissions/my-status/class/${classId}`)).data;
    return response.data;
}

/**
 * Get my submission status for a specific assessment (Student)
 */
export async function getMySubmissionStatus(assessmentId: string | number): Promise<MySubmissionResponseDto> {
    const response = (await axiosInstance.get(`/submissions/${assessmentId}/my-status`)).data;
    return unwrapSubmissionResponse(response);
}

/**
 * Get detailed submission information for a specific submission (Student)
 */
export async function getSubmissionDetails(submissionId: string | number): Promise<SubmissionViewerResponseDto> {
    const response = (await axiosInstance.get(`/submissions/${submissionId}/student`)).data;
    return response.data;
}

/**
 * Get detailed submission information for a specific submission (Teacher)
 */
export async function getSubmissionDetailsTeacher(submissionId: string | number): Promise<SubmissionViewerResponseDto> {
    const response = (await axiosInstance.get(`/submissions/${submissionId}/teacher`)).data;
    return response.data;
}

/**
 * Get submission roster for an assessment (Teacher)
 */
export async function getSubmissionRoster(assessmentId: string | number): Promise<(TeamRosterItemDto | IndividualRosterItemDto)[]> {
    const response = (await axiosInstance.get(`/submissions/assessment/${assessmentId}/roster`)).data;
    return response.data;
}

/**
 * Get submission statistics for an assessment (Teacher)
 */
export async function getSubmissionStats(assessmentId: string | number): Promise<AssessmentStatsResponseDto> {
    const response = (await axiosInstance.get(`/submissions/assessment/${assessmentId}/stats`)).data;
    return response.data;
}

/**
 * Grade a submission (Teacher)
 */
export async function gradeSubmission(submissionId: string | number, data: GradeSubmissionDTO): Promise<EvaluationResponseDto> {
    const response = (await axiosInstance.post(`/submissions/${submissionId}/grade`, data)).data;
    return response.data;
}

/**
 * Add line-by-line feedback to a submission (Teacher)
 */
export async function addFeedback(submissionId: number, data: FeedbackItemDto): Promise<AddFeedbackResponseDto> {
    const response = (await axiosInstance.post(`/submissions/${submissionId}/feedback`, {
        path: data.path,
        startLine: data.startLine,
        endLine: data.endLine,
        message: data.message,
        type: data.type,
    })).data;
    return response.data;
}

/**
 * Update a feedback item (Teacher)
 */
export async function updateFeedback(submissionId: number, feedbackId: string, data: FeedbackItemDto): Promise<UpdateFeedbackResponseDto> {
    const response = (await axiosInstance.patch(`/submissions/${submissionId}/feedback/${feedbackId}`, data)).data;
    return response.data;
}

/**
 * Submit a draft submission as final (Student)
 */
export async function submitSubmission(assessmentId: string | number): Promise<MySubmissionResponseDto> {
    const response = (await axiosInstance.post(`/submissions/${assessmentId}/submit`)).data;
    return response.data;
}

/**
 * Unsubmit a submission (Student) - Only allowed before grading
 */
export async function unsubmitSubmission(submissionId: string | number): Promise<MySubmissionResponseDto> {
    const response = (await axiosInstance.post(`/submissions/${submissionId}/unsubmit`)).data;
    return response.data;
}

/**
 * Approve submission evaluation (Teacher)
 */
export async function approveSubmission(submissionId: number): Promise<ApproveSubmissionResponseDto> {
    const response = await axiosInstance.patch(`/submissions/approve/${submissionId}`);
    return response.data?.data ?? response.data;
}

/**
 * Save or update draft assignment (Student) - Backend-driven state sync
 */
export async function saveDraftAssignment(
    assessmentId: string | number,
    data: {
        resourceId?: string | number;
        githubUrl?: string;
        comments?: string;
    }
): Promise<MySubmissionResponseDto> {
    const response = (await axiosInstance.patch(`/submissions/${assessmentId}/submit`, data)).data;
    return unwrapSubmissionResponse(response);
}

const submissionService = {
    getMySubmissionStatusInClass,
    getMySubmissionStatus,
    getSubmissionDetails,
    getSubmissionDetailsTeacher,
    getSubmissionRoster,
    getSubmissionStats,
    gradeSubmission,
    addFeedback,
    updateFeedback,
    submitSubmission,
    unsubmitSubmission,
    saveDraftAssignment,
    approveSubmission,
};

export default submissionService;
