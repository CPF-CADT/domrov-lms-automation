import { Evaluation } from './evaluation.entity';

export interface EvaluationResponse {
  evaluationId: string;
  submissionId: string;
  assignmentId?: string;
  language: string;
  status: Evaluation['status'];
  score?: number;
  feedback?: string;
  errorCode?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface EvaluationQueuedResponse {
  evaluationId: string;
  status: 'queued';
}

export interface EvaluationQuotaResponse {
  provider: string;
  model: string;
  period: string;
  limit: number;
  used: number;
  remaining: number;
  reserved: number;
}

export function toEvaluationResponse(record: Evaluation): EvaluationResponse {
  return {
    evaluationId: record.evaluationId,
    submissionId: record.submissionId,
    assignmentId: record.assignmentId,
    language: record.language,
    status: record.status,
    score: record.score == null ? undefined : Number(record.score),
    feedback: record.feedback,
    errorCode: record.errorCode,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function toEvaluationQueuedResponse(record: Pick<Evaluation, 'evaluationId'>): EvaluationQueuedResponse {
  return { evaluationId: record.evaluationId, status: 'queued' };
}

export function toEvaluationQuotaResponse(quota: EvaluationQuotaResponse): EvaluationQuotaResponse {
  return { ...quota };
}
