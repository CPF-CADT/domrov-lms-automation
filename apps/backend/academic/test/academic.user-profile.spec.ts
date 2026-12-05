import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { readFileSync } from 'node:fs';
import { AcademicService } from '../src/academic.service';
import { UserServiceClient } from '../src/user-service.client';
import { AcademicClass, Assignment, AssignmentResource, Enrollment, Resource, Rubric, Submission, Team, TeamMember } from '../src/entities';

const repository = (overrides: Record<string, unknown> = {}) => ({ findOneBy: jest.fn(), findBy: jest.fn().mockResolvedValue([]), find: jest.fn().mockResolvedValue([]), create: jest.fn((value: any) => value), save: jest.fn(async (value: any) => ({ id: value.id ?? 'generated', ...value })), countBy: jest.fn().mockResolvedValue(0), ...overrides });

describe('Academic user profile boundary', () => {
  it('batches unique student IDs and keeps rows when a profile is missing', async () => {
    const enrollments = repository({ findBy: jest.fn().mockResolvedValue([{ id: 'e1', classId: 'c1', userId: '101', role: 'student', status: 'active' }, { id: 'e2', classId: 'c1', userId: '102', role: 'student', status: 'active' }]) });
    const userService = { getProfiles: jest.fn().mockResolvedValue(new Map([['101', { userId: '101', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test' }]])) };
    const providers = [[AcademicClass, repository({ findOneBy: jest.fn().mockResolvedValue({ id: 'c1', ownerId: 'teacher' }) })], [Enrollment, enrollments], [Team, repository()], [TeamMember, repository()], [Assignment, repository()], [Rubric, repository()], [Resource, repository()], [Submission, repository()], [AssignmentResource, repository()]].map(([token, value]) => ({ provide: getRepositoryToken(token as any), useValue: value }));
    const module = await Test.createTestingModule({ providers: [AcademicService, { provide: 'EvaluationClient', useValue: {} }, { provide: UserServiceClient, useValue: userService }, ...providers] }).compile();
    const result = await module.get(AcademicService).listStudents('c1', 'teacher', { requestId: 'req-1', authorization: 'Bearer test-token' });
    expect(userService.getProfiles).toHaveBeenCalledWith(['101', '102'], { requestId: 'req-1', authorization: 'Bearer test-token' });
    expect(result).toEqual([expect.objectContaining({ userId: 101, id: 'e1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test' }), expect.objectContaining({ userId: 102, id: 'e2' })]);
    expect(result[1]).not.toHaveProperty('firstName');
  });

  it('has no direct Auth database dependency', () => {
    const source = readFileSync('src/academic.service.ts', 'utf8');
    const packageJson = readFileSync('package.json', 'utf8');
    expect(source).not.toContain('AUTH_DATABASE_URL');
    expect(source).not.toContain('new Pool');
    expect(source).not.toContain('FROM users');
    expect(packageJson).not.toContain('AUTH_DATABASE_URL');
  });
});
