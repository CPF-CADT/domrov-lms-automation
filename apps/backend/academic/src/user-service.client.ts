import { Injectable } from '@nestjs/common';

export interface RequestContext {
  requestId?: string;
  traceId?: string;
  authorization?: string;
}

export interface UserProfile {
  userId: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  profilePictureUrl?: string;
}

export class UserServiceError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = 'UserServiceError';
  }
}

@Injectable()
export class UserServiceClient {
  private readonly baseUrl = (process.env.USER_SERVICE_URL ?? 'http://user:3001').replace(/\/$/, '');
  private readonly timeoutMs = Number(process.env.USER_SERVICE_TIMEOUT_MS ?? 3000);

  async getProfile(userId: string, context: RequestContext = {}): Promise<UserProfile | undefined> {
    const response = await this.request(`/users/${encodeURIComponent(userId)}/profile`, { method: 'GET' }, context);
    if (response.status === 404) return undefined;
    return this.profileFrom(await this.json(response));
  }

  async getProfiles(userIds: string[], context: RequestContext = {}): Promise<Map<string, UserProfile>> {
    const uniqueUserIds = [...new Set(userIds
      .map((userId) => Number(userId))
      .filter((userId) => Number.isInteger(userId) && userId > 0))];
    if (!uniqueUserIds.length) return new Map();
    const response = await this.request('/users/profiles/batch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userIds: uniqueUserIds }),
    }, context);
    const payload = await this.json(response) as unknown;
    const profiles = Array.isArray(payload) ? payload : this.extractProfiles(payload);
    return new Map(profiles.map((profile) => [profile.userId, profile]));
  }

  private async request(path: string, init: RequestInit, context: RequestContext): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const headers = new Headers(init.headers);
      if (context.requestId) headers.set('X-Request-Id', context.requestId);
      if (context.traceId) headers.set('X-Trace-Id', context.traceId);
      if (context.authorization) headers.set('Authorization', context.authorization);
      const response = await fetch(`${this.baseUrl}${path}`, { ...init, headers, signal: controller.signal });
      if (!response.ok && response.status !== 404) throw new UserServiceError(`User Service request failed with status ${response.status}`, response.status);
      return response;
    } catch (error) {
      if (error instanceof UserServiceError) throw error;
      if (error instanceof DOMException && error.name === 'AbortError') throw new UserServiceError('User Service request timed out');
      throw new UserServiceError('User Service request failed');
    } finally {
      clearTimeout(timer);
    }
  }

  private async json(response: Response): Promise<unknown> {
    if (response.status === 204) return undefined;
    try { return await response.json(); } catch { throw new UserServiceError('User Service returned invalid JSON', response.status); }
  }

  private extractProfiles(payload: unknown): UserProfile[] {
    if (!payload || typeof payload !== 'object') return [];
    const value = payload as { data?: unknown; profiles?: unknown };
    const candidates = Array.isArray(value.profiles) ? value.profiles : value.data;
    return Array.isArray(candidates) ? candidates.map((profile) => this.profileFrom(profile)).filter((profile): profile is UserProfile => profile !== undefined) : [];
  }

  private profileFrom(payload: unknown): UserProfile | undefined {
    const value = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const nested = value.data && typeof value.data === 'object' ? value.data as Record<string, unknown> : value;
    const userId = nested.userId ?? nested.id;
    if (userId === undefined || userId === null) return undefined;
    return { userId: String(userId), firstName: this.stringValue(nested.firstName), lastName: this.stringValue(nested.lastName), email: this.stringValue(nested.email), profilePictureUrl: this.stringValue(nested.profilePictureUrl) };
  }

  private stringValue(value: unknown): string | undefined { return value === undefined || value === null ? undefined : String(value); }
}
