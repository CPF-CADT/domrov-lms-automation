import { UserServiceClient, UserServiceError } from '../src/user-service.client';

const response = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('UserServiceClient', () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.USER_SERVICE_URL;
  const originalTimeout = process.env.USER_SERVICE_TIMEOUT_MS;

  beforeEach(() => {
    process.env.USER_SERVICE_URL = 'http://users.test';
    process.env.USER_SERVICE_TIMEOUT_MS = '20';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.USER_SERVICE_URL; else process.env.USER_SERVICE_URL = originalUrl;
    if (originalTimeout === undefined) delete process.env.USER_SERVICE_TIMEOUT_MS; else process.env.USER_SERVICE_TIMEOUT_MS = originalTimeout;
  });

  it('looks up a single profile and propagates request context', async () => {
    const fetchMock = jest.fn().mockResolvedValue(response(200, { id: 'u1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test', profilePictureUrl: '/ada.png' }));
    global.fetch = fetchMock;
    await expect(new UserServiceClient().getProfile('u1', { requestId: 'req-1', traceId: 'trace-1', authorization: 'Bearer test-token' })).resolves.toEqual({ userId: 'u1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test', profilePictureUrl: '/ada.png' });
    expect(fetchMock).toHaveBeenCalledWith('http://users.test/users/u1/profile', expect.objectContaining({ headers: expect.any(Headers) }));
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get('x-request-id')).toBe('req-1');
    expect(headers.get('x-trace-id')).toBe('trace-1');
    expect(headers.get('authorization')).toBe('Bearer test-token');
  });

  it('deduplicates batch IDs and tolerates missing profiles', async () => {
    const fetchMock = jest.fn().mockResolvedValue(response(200, { profiles: [{ userId: 'u1', firstName: 'Ada' }] }));
    global.fetch = fetchMock;
    const result = await new UserServiceClient().getProfiles(['u1', 'u1', 'u2']);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ userIds: ['u1', 'u2'] });
    expect(result.get('u1')?.firstName).toBe('Ada');
    expect(result.has('u2')).toBe(false);
  });

  it('reports timeout and upstream errors', async () => {
    global.fetch = jest.fn().mockImplementation((_url, init: RequestInit) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))));
    await expect(new UserServiceClient().getProfile('u1')).rejects.toMatchObject({ name: 'UserServiceError', message: 'User Service request timed out' });
    global.fetch = jest.fn().mockResolvedValue(response(503, { error: 'offline' }));
    await expect(new UserServiceClient().getProfile('u1')).rejects.toBeInstanceOf(UserServiceError);
  });
});
