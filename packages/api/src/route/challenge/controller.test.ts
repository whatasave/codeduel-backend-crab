import { describe, test, jest, expect, afterEach, spyOn, beforeAll, beforeEach } from 'bun:test';

import { Logger } from '@codeduel-backend-crab/logger';
import { Router } from '@glass-cannon/router';

import type { Config as AuthConfig } from '@/route/auth/config';
import type { SessionUser } from '@/route/auth/data';
import { AuthMiddleware } from '@/route/auth/middleware';
import type { AuthRepository } from '@/route/auth/repository';
import { AuthService } from '@/route/auth/service';
import type { Permission } from '@/route/permission/data';
import type { PermissionRepository } from '@/route/permission/repository';
import { PermissionService } from '@/route/permission/service';

import { ChallengeController } from './controller';
import type {
  ChallengeWithUser,
  ChallengeWithUserAndTestCases,
  CreateChallengeBody,
  Challenge,
} from './data';
import type { ChallengeRepository } from './repository';
import { ChallengeService } from './service';

describe('Route.Challenge.Controller', () => {
  let service: ChallengeService;
  let authService: AuthService;
  let controller: ChallengeController;
  let router: Router;

  const authConfig = {
    accessToken: { cookie: { name: 'access-token' } },
    refreshToken: { cookie: { name: 'refresh-token' } },
    csrfToken: {
      secret: 'csrf-secret',
      headerName: 'X-CSRF-Token',
      cookie: { name: 'csrf-token' },
    },
  } as AuthConfig;

  const now = new Date().toISOString();
  const perm = (id: number, name: string): Permission => ({
    id,
    resource: 'challenge',
    name,
    createdAt: now,
    updatedAt: now,
  });

  const permissions = {
    create: perm(1, 'create'),
    updateOwn: perm(2, 'update:own'),
    updateAny: perm(3, 'update:any'),
    deleteOwn: perm(4, 'delete:own'),
    deleteAny: perm(5, 'delete:any'),
  };

  const makeSessionUser = (id: number, userPermissions: Permission[]): SessionUser => ({
    id,
    username: `user-${id}`,
    permissions: userPermissions,
    sessionId: 1,
  });

  const mockChallenge: Challenge = {
    id: 1,
    ownerId: 1,
    title: 'Test Challenge',
    description: 'This is a test challenge',
    content: 'print("Hello, World!")',
    createdAt: now,
    updatedAt: now,
  };

  const mockChallengeWithUser: ChallengeWithUser = {
    id: 1,
    owner: {
      id: 1,
      username: 'testuser',
      name: 'Test User',
      avatar: 'avatar.png',
      backgroundImage: 'background.png',
      biography: 'This is a test user',
      createdAt: now,
      updatedAt: now,
    },
    title: 'Test Challenge',
    description: 'This is a test challenge',
    content: 'print("Hello, World!")',
    createdAt: now,
    updatedAt: now,
  };

  const mockChallengeWithUserAndTestCases: ChallengeWithUserAndTestCases = {
    ...mockChallengeWithUser,
    testCases: [{ input: 'input', output: 'output' }],
  };

  function authRequest(
    method: string,
    path: string,
    options: { body?: unknown; withCsrf?: boolean; authenticated?: boolean } = {}
  ): Request {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    const cookies: string[] = [];
    if (options.authenticated !== false) {
      cookies.push(`${authConfig.accessToken.cookie.name}=access-token`);
    }
    if (options.withCsrf !== false) {
      const csrfToken = authService.csrfToken(1);
      cookies.push(`${authConfig.csrfToken.cookie.name}=${csrfToken}`);
      headers.set(authConfig.csrfToken.headerName, csrfToken);
    }
    if (cookies.length > 0) headers.set('cookie', cookies.join('; '));

    return new Request(`http://localhost${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  }

  beforeAll(async () => {
    authService = new AuthService(
      {} as AuthRepository,
      new PermissionService({} as PermissionRepository),
      authConfig
    );
    service = new ChallengeService({} as ChallengeRepository);
    controller = new ChallengeController(
      service,
      new AuthMiddleware(authService),
      Logger.create({ level: 'silent', serviceName: 'test' })
    );
    router = Router.from(controller.setup());
  });

  beforeEach(() => {
    spyOn(authService, 'verifySession').mockResolvedValue(
      makeSessionUser(1, [permissions.create, permissions.updateOwn, permissions.deleteOwn])
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('create', () => {
    const mockCreateChallenge: CreateChallengeBody = {
      title: 'Test Challenge',
      description: 'This is a test challenge',
      content: 'print("Hello, World!")',
    };

    test('should create a challenge using session ownerId', async () => {
      const spyCreate = spyOn(service, 'create').mockResolvedValue(mockChallenge);

      const response = await router.handle(authRequest('POST', '/', { body: mockCreateChallenge }));

      expect(spyCreate).toHaveBeenCalledTimes(1);
      expect(spyCreate).toHaveBeenCalledWith(
        { ...mockCreateChallenge, ownerId: 1 },
        expect.any(Object)
      );
      expect(response.status).toBe(201);
      expect(await response.json()).toEqual(mockChallenge);
    });

    test('should ignore ownerId in the body', async () => {
      const spyCreate = spyOn(service, 'create').mockResolvedValue(mockChallenge);

      const response = await router.handle(
        authRequest('POST', '/', { body: { ...mockCreateChallenge, ownerId: 2 } })
      );

      expect(spyCreate).toHaveBeenCalledTimes(1);
      expect(spyCreate.mock.calls[0]?.[0].ownerId).toBe(1);
      expect(response.status).toBe(201);
    });

    test('should return 401 when unauthenticated', async () => {
      const spyCreate = spyOn(service, 'create');
      const response = await router.handle(
        authRequest('POST', '/', { body: mockCreateChallenge, authenticated: false })
      );

      expect(response.status).toBe(401);
      expect(spyCreate).not.toHaveBeenCalled();
    });

    test('should return 403 when CSRF token is missing', async () => {
      const spyCreate = spyOn(service, 'create');
      const response = await router.handle(
        authRequest('POST', '/', { body: mockCreateChallenge, withCsrf: false })
      );

      expect(response.status).toBe(403);
      expect(spyCreate).not.toHaveBeenCalled();
    });

    test('should return 403 when user lacks challenge:create permission', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(makeSessionUser(1, []));
      const spyCreate = spyOn(service, 'create');

      const response = await router.handle(authRequest('POST', '/', { body: mockCreateChallenge }));

      expect(response.status).toBe(403);
      expect(spyCreate).not.toHaveBeenCalled();
    });
  });

  describe('byId', () => {
    test('should get a challenge by id', async () => {
      const spyById = spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);

      const response = await router.handle(new Request('http://localhost/1', { method: 'GET' }));

      expect(spyById).toHaveBeenCalledTimes(1);
      expect(spyById).toHaveBeenCalledWith(1, expect.any(Object));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(mockChallengeWithUserAndTestCases);
    });

    test('should return 404 if challenge not found', async () => {
      const spyById = spyOn(service, 'byId').mockResolvedValue(undefined);

      const response = await router.handle(new Request('http://localhost/1', { method: 'GET' }));

      expect(spyById).toHaveBeenCalledTimes(1);
      expect(spyById).toHaveBeenCalledWith(1, expect.any(Object));
      expect(response.status).toBe(404);
    });

    test('should return 400 when id is not an integer', async () => {
      const spyById = spyOn(service, 'byId');

      const response = await router.handle(new Request('http://localhost/1.5', { method: 'GET' }));

      expect(response.status).toBe(400);
      expect(spyById).not.toHaveBeenCalled();
    });
  });

  describe('all', () => {
    test('should get all challenges', async () => {
      const spyAll = spyOn(service, 'all').mockResolvedValue([mockChallengeWithUser]);

      const response = await router.handle(new Request('http://localhost/', { method: 'GET' }));

      expect(spyAll).toHaveBeenCalledTimes(1);
      expect(spyAll).toHaveBeenCalledWith(expect.any(Object));
      expect(response.status).toEqual(200);
      expect(await response.json()).toEqual([mockChallengeWithUser]);
    });
  });

  describe('update', () => {
    const updatedChallenge = {
      id: 1,
      title: 'Updated Title',
      description: 'This is an updated test challenge',
      content: 'print("Hello, Updated World!")',
    };

    test('should update own challenge with update:own permission', async () => {
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyUpdate = spyOn(service, 'update').mockResolvedValue(mockChallenge);

      const response = await router.handle(authRequest('PUT', '/', { body: updatedChallenge }));

      expect(spyUpdate).toHaveBeenCalledTimes(1);
      expect(spyUpdate).toHaveBeenCalledWith(updatedChallenge, expect.any(Object));
      expect(response.status).toEqual(200);
      expect(await response.json()).toEqual(mockChallenge);
    });

    test('should update another user challenge with update:any permission', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(
        makeSessionUser(2, [permissions.updateAny])
      );
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyUpdate = spyOn(service, 'update').mockResolvedValue(mockChallenge);

      const response = await router.handle(authRequest('PUT', '/', { body: updatedChallenge }));

      expect(spyUpdate).toHaveBeenCalledTimes(1);
      expect(response.status).toEqual(200);
    });

    test('should return 401 when unauthenticated', async () => {
      const response = await router.handle(
        authRequest('PUT', '/', { body: updatedChallenge, authenticated: false })
      );

      expect(response.status).toBe(401);
    });

    test('should return 403 if owner lacks update permission', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(makeSessionUser(1, []));
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyUpdate = spyOn(service, 'update');

      const response = await router.handle(authRequest('PUT', '/', { body: updatedChallenge }));

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: 'Not allowed to update this challenge',
        code: 'FORBIDDEN',
      });
      expect(spyUpdate).not.toHaveBeenCalled();
    });

    test('should return 403 if non-owner has only update:own', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(
        makeSessionUser(2, [permissions.updateOwn])
      );
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyUpdate = spyOn(service, 'update');

      const response = await router.handle(authRequest('PUT', '/', { body: updatedChallenge }));

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: 'Not allowed to update this challenge',
        code: 'FORBIDDEN',
      });
      expect(spyUpdate).not.toHaveBeenCalled();
    });

    test('should return 404 when challenge does not exist', async () => {
      spyOn(service, 'byId').mockResolvedValue(undefined);
      const spyUpdate = spyOn(service, 'update');

      const response = await router.handle(
        authRequest('PUT', '/', { body: { ...updatedChallenge, id: 999 } })
      );

      expect(response.status).toBe(404);
      expect(spyUpdate).not.toHaveBeenCalled();
    });

    test('should update own challenge with only update:any permission', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(
        makeSessionUser(1, [permissions.updateAny])
      );
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyUpdate = spyOn(service, 'update').mockResolvedValue(mockChallenge);

      const response = await router.handle(authRequest('PUT', '/', { body: updatedChallenge }));

      expect(spyUpdate).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(200);
    });

    test('should return 403 when CSRF token is missing', async () => {
      const spyById = spyOn(service, 'byId');
      const spyUpdate = spyOn(service, 'update');

      const response = await router.handle(
        authRequest('PUT', '/', { body: updatedChallenge, withCsrf: false })
      );

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: 'INVALID_CSRF_TOKEN' });
      expect(spyById).not.toHaveBeenCalled();
      expect(spyUpdate).not.toHaveBeenCalled();
    });

    test('should return 404 when challenge disappears before the update', async () => {
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyUpdate = spyOn(service, 'update').mockResolvedValue(undefined);

      const response = await router.handle(authRequest('PUT', '/', { body: updatedChallenge }));

      expect(spyUpdate).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(404);
    });
  });

  describe('delete', () => {
    test('should delete own challenge with delete:own permission', async () => {
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyDelete = spyOn(service, 'delete').mockResolvedValue(true);

      const response = await router.handle(authRequest('DELETE', '/1'));

      expect(spyDelete).toHaveBeenCalledTimes(1);
      expect(spyDelete).toHaveBeenCalledWith(1, expect.any(Object));
      expect(response.status).toBe(204);
    });

    test('should delete another user challenge with delete:any permission', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(
        makeSessionUser(2, [permissions.deleteAny])
      );
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyDelete = spyOn(service, 'delete').mockResolvedValue(true);

      const response = await router.handle(authRequest('DELETE', '/1'));

      expect(spyDelete).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(204);
    });

    test('should return 401 when unauthenticated', async () => {
      const response = await router.handle(authRequest('DELETE', '/1', { authenticated: false }));

      expect(response.status).toBe(401);
    });

    test('should return 403 if owner lacks delete permission', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(makeSessionUser(1, []));
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyDelete = spyOn(service, 'delete');

      const response = await router.handle(authRequest('DELETE', '/1'));

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: 'Not allowed to delete this challenge',
        code: 'FORBIDDEN',
      });
      expect(spyDelete).not.toHaveBeenCalled();
    });

    test('should return 403 if non-owner has only delete:own', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(
        makeSessionUser(2, [permissions.deleteOwn])
      );
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyDelete = spyOn(service, 'delete');

      const response = await router.handle(authRequest('DELETE', '/1'));

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: 'Not allowed to delete this challenge',
        code: 'FORBIDDEN',
      });
      expect(spyDelete).not.toHaveBeenCalled();
    });

    test('should return 404 when challenge does not exist', async () => {
      spyOn(service, 'byId').mockResolvedValue(undefined);
      const spyDelete = spyOn(service, 'delete');

      const response = await router.handle(authRequest('DELETE', '/999'));

      expect(response.status).toBe(404);
      expect(spyDelete).not.toHaveBeenCalled();
    });

    test('should delete own challenge with only delete:any permission', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue(
        makeSessionUser(1, [permissions.deleteAny])
      );
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyDelete = spyOn(service, 'delete').mockResolvedValue(true);

      const response = await router.handle(authRequest('DELETE', '/1'));

      expect(spyDelete).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(204);
    });

    test('should return 403 when CSRF token is missing', async () => {
      const spyById = spyOn(service, 'byId');
      const spyDelete = spyOn(service, 'delete');

      const response = await router.handle(authRequest('DELETE', '/1', { withCsrf: false }));

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: 'INVALID_CSRF_TOKEN' });
      expect(spyById).not.toHaveBeenCalled();
      expect(spyDelete).not.toHaveBeenCalled();
    });

    test('should return 404 when challenge disappears before the delete', async () => {
      spyOn(service, 'byId').mockResolvedValue(mockChallengeWithUserAndTestCases);
      const spyDelete = spyOn(service, 'delete').mockResolvedValue(false);

      const response = await router.handle(authRequest('DELETE', '/1'));

      expect(spyDelete).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(404);
    });

    test('should return 400 when id is not an integer', async () => {
      const spyById = spyOn(service, 'byId');
      const spyDelete = spyOn(service, 'delete');

      const response = await router.handle(authRequest('DELETE', '/1.5'));

      expect(response.status).toBe(400);
      expect(spyById).not.toHaveBeenCalled();
      expect(spyDelete).not.toHaveBeenCalled();
    });
  });

  describe('random', () => {
    test('should get a random challenge', async () => {
      const spyRandom = spyOn(service, 'random').mockResolvedValue(
        mockChallengeWithUserAndTestCases
      );

      const response = await router.handle(
        new Request('http://localhost/random', { method: 'GET' })
      );

      expect(spyRandom).toHaveBeenCalledTimes(1);
      expect(spyRandom).toHaveBeenCalledWith(expect.any(Object));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(mockChallengeWithUserAndTestCases);
    });

    test('should return undefined if no challenges exist', async () => {
      const spyRandom = spyOn(service, 'random').mockResolvedValue(undefined);

      const response = await router.handle(
        new Request('http://localhost/random', { method: 'GET' })
      );

      expect(spyRandom).toHaveBeenCalledTimes(1);
      expect(spyRandom).toHaveBeenCalledWith(expect.any(Object));
      expect(response.status).toBe(404);
    });
  });
});
