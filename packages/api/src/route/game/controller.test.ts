import { describe, test, jest, expect, afterEach, spyOn, beforeAll } from 'bun:test';

import { Logger } from '@codeduel-backend-crab/logger';
import { Router } from '@glass-cannon/router';

import type { Config as AuthConfig } from '@/route/auth/config';
import { AuthMiddleware } from '@/route/auth/middleware';
import type { AuthRepository } from '@/route/auth/repository';
import { AuthService } from '@/route/auth/service';
import type { PermissionRepository } from '@/route/permission/repository';
import { PermissionService } from '@/route/permission/service';

import { GameController } from './controller';
import { DEFAULT_MODE, type GameWithUserData, type GameWithUsersData } from './data';
import type { GameRepository } from './repository';
import { GameService } from './service';

describe('Route.Game.Controller', () => {
  let service: GameService;
  let authService: AuthService;
  let router: Router;

  const mockUser = { id: 1, username: 'testuser', createdAt: new Date().toISOString() };
  const uniqueId = '6a1f7f8e-2c4b-4d39-9a43-5f0f7d3c1b11';

  const mockGame: GameWithUsersData = {
    game: {
      id: 1,
      uniqueId,
      challenge: {
        id: 1,
        owner: mockUser,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
        testCases: 2,
        createdAt: new Date().toISOString(),
      },
      ownerId: 1,
      ended: false,
      mode: DEFAULT_MODE,
      maxPlayers: 8,
      duration: 900,
      allowedLanguages: ['python', 'javascript'],
      createdAt: new Date().toISOString(),
    },
    userData: [{ user: mockUser, code: 'print(1)', testsPassed: 1, showCode: false }],
  };

  const mockGameOfUser: GameWithUserData = {
    game: mockGame.game,
    userData: { user: mockUser, testsPassed: 1, showCode: false },
  };

  const json = (
    method: string,
    body: unknown,
    headers: Record<string, string> = {}
  ): RequestInit => ({
    method,
    headers: new Headers({ 'Content-Type': 'application/json', ...headers }),
    body: JSON.stringify(body),
  });

  const authHeaders = (): Record<string, string> => ({
    cookie: `access-token=token; csrf-token=${authService.csrfToken(1)}`,
    'X-CSRF-Token': authService.csrfToken(1),
  });

  beforeAll(async () => {
    authService = new AuthService(
      {} as AuthRepository,
      new PermissionService({} as PermissionRepository),
      {
        accessToken: { cookie: { name: 'access-token' } },
        csrfToken: {
          secret: 'csrf-secret',
          headerName: 'X-CSRF-Token',
          cookie: { name: 'csrf-token' },
        },
      } as AuthConfig
    );
    service = new GameService({} as GameRepository);
    const controller = new GameController(
      service,
      new AuthMiddleware(authService),
      Logger.create({ level: 'silent', serviceName: 'test' })
    );
    router = Router.from(controller.setup());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('all', () => {
    test('should return all the games', async () => {
      spyOn(service, 'all').mockResolvedValue([mockGame]);

      const response = await router.handle(new Request('http://localhost/'));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual([mockGame]);
    });
  });

  describe('byUniqueId', () => {
    test.each(['', '/results'])('GET /:uniqueId%s should return the game', async (suffix) => {
      const spy = spyOn(service, 'byUniqueId').mockResolvedValue(mockGame);

      const response = await router.handle(new Request(`http://localhost/${uniqueId}${suffix}`));

      expect(spy).toHaveBeenCalledWith(uniqueId, expect.any(Object));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(mockGame);
    });

    test.each(['', '/results'])('GET /:uniqueId%s should return 404', async (suffix) => {
      spyOn(service, 'byUniqueId').mockResolvedValue(undefined);

      const response = await router.handle(new Request(`http://localhost/${uniqueId}${suffix}`));

      expect(response.status).toBe(404);
    });
  });

  describe('create', () => {
    // Body sent by the lobby when a game starts.
    const lobbyBody = {
      uniqueId,
      ownerId: 1,
      users: [1, 2],
      challengeId: 1,
      modeId: 1,
      ended: false,
      maxPlayers: 8,
      allowedLanguages: 'python,javascript',
      gameDuration: 900,
    };

    test('should create the game sent by the lobby', async () => {
      const spy = spyOn(service, 'create').mockResolvedValue(mockGame);

      const response = await router.handle(
        new Request('http://localhost/', json('POST', lobbyBody))
      );

      expect(spy).toHaveBeenCalledWith(lobbyBody, expect.any(Object));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(mockGame);
    });

    test('should accept the allowed languages as a list', async () => {
      const body = { ...lobbyBody, allowedLanguages: ['python'] };
      const spy = spyOn(service, 'create').mockResolvedValue(mockGame);

      const response = await router.handle(new Request('http://localhost/', json('POST', body)));

      expect(spy).toHaveBeenCalledWith(body, expect.any(Object));
      expect(response.status).toBe(200);
    });

    test('should return 409 if the game already exists', async () => {
      spyOn(service, 'create').mockResolvedValue(undefined);

      const response = await router.handle(
        new Request('http://localhost/', json('POST', lobbyBody))
      );

      expect(response.status).toBe(409);
    });
  });

  describe('submit', () => {
    // Body sent by the lobby on submission.
    const lobbyBody = {
      userId: 1,
      gameId: uniqueId,
      code: 'print(1)',
      language: 'python',
      testsPassed: 2,
      submittedAt: '2025-11-19 10:00:00.123 +0000 UTC',
    };

    test('should save the submission', async () => {
      const spy = spyOn(service, 'updateSubmission').mockResolvedValue(true);

      const response = await router.handle(
        new Request(`http://localhost/${uniqueId}/submit`, json('PATCH', lobbyBody))
      );

      expect(spy).toHaveBeenCalledWith(uniqueId, lobbyBody, expect.any(Object));
      expect(response.status).toBe(204);
    });

    test('should return 404 if game or player not found', async () => {
      spyOn(service, 'updateSubmission').mockResolvedValue(false);

      const response = await router.handle(
        new Request(`http://localhost/${uniqueId}/submit`, json('PATCH', lobbyBody))
      );

      expect(response.status).toBe(404);
    });
  });

  describe('endGame', () => {
    test('should end the game', async () => {
      const spy = spyOn(service, 'endGame').mockResolvedValue(true);

      const response = await router.handle(
        new Request(`http://localhost/${uniqueId}/endgame`, json('PATCH', {}))
      );

      expect(spy).toHaveBeenCalledWith(uniqueId, expect.any(Object));
      expect(response.status).toBe(204);
    });

    test('should return 404 if game not found', async () => {
      spyOn(service, 'endGame').mockResolvedValue(false);

      const response = await router.handle(
        new Request(`http://localhost/${uniqueId}/endgame`, json('PATCH', {}))
      );

      expect(response.status).toBe(404);
    });
  });

  describe('shareCode', () => {
    test('should share the code of the logged user', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue({
        id: 1,
        username: 'testuser',
        permissions: [],
        sessionId: 1,
      });
      const spy = spyOn(service, 'shareCode').mockResolvedValue(true);

      const response = await router.handle(
        new Request(
          'http://localhost/sharecode',
          json('PATCH', { lobbyId: 1, showCode: true }, authHeaders())
        )
      );

      expect(spy).toHaveBeenCalledWith(1, 1, true, expect.any(Object));
      expect(response.status).toBe(204);
    });

    test('should accept the unique id of the game', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue({
        id: 1,
        username: 'testuser',
        permissions: [],
        sessionId: 1,
      });
      const spy = spyOn(service, 'shareCode').mockResolvedValue(true);

      const response = await router.handle(
        new Request(
          'http://localhost/sharecode',
          json('PATCH', { lobbyId: uniqueId, showCode: true }, authHeaders())
        )
      );

      expect(spy).toHaveBeenCalledWith(uniqueId, 1, true, expect.any(Object));
      expect(response.status).toBe(204);
    });

    test('should return 401 without a session', async () => {
      const spy = spyOn(service, 'shareCode');

      const response = await router.handle(
        new Request('http://localhost/sharecode', json('PATCH', { lobbyId: 1, showCode: true }))
      );

      expect(spy).not.toHaveBeenCalled();
      expect(response.status).toBe(401);
    });
  });

  describe('byUserId', () => {
    test('should return the games of the user', async () => {
      const spy = spyOn(service, 'byUserId').mockResolvedValue([mockGameOfUser]);

      const response = await router.handle(new Request('http://localhost/user/1'));

      expect(spy).toHaveBeenCalledWith(1, expect.any(Object));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual([mockGameOfUser]);
    });
  });

  describe('invalid ids', () => {
    test.each(['1.5', 'true', '1e2', '0x1', '0', '-1', '01', '2147483648', 'abc'])(
      'should reject the user id %s',
      async (id) => {
        const spy = spyOn(service, 'byUserId').mockResolvedValue([]);

        const response = await router.handle(new Request(`http://localhost/user/${id}`));

        expect(response.status).toBe(400);
        expect(spy).not.toHaveBeenCalled();
      }
    );

    test('should reject a game id that is not a uuid', async () => {
      const spies = [
        spyOn(service, 'byUniqueId').mockResolvedValue(mockGame),
        spyOn(service, 'updateSubmission').mockResolvedValue(true),
        spyOn(service, 'endGame').mockResolvedValue(true),
      ];
      const submission = { userId: 1, code: 'print(1)', language: 'python', testsPassed: 1 };

      for (const request of [
        new Request('http://localhost/1'),
        new Request('http://localhost/1/results'),
        new Request('http://localhost/1/submit', json('PATCH', submission)),
        new Request('http://localhost/1/endgame', json('PATCH', {})),
      ]) {
        expect((await router.handle(request)).status).toBe(400);
      }
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    });

    test('should reject a decimal user id in a submission', async () => {
      const spy = spyOn(service, 'updateSubmission').mockResolvedValue(true);

      const response = await router.handle(
        new Request(
          `http://localhost/${uniqueId}/submit`,
          json('PATCH', { userId: 1.5, code: 'print(1)', language: 'python', testsPassed: 1 })
        )
      );

      expect(response.status).toBe(400);
      expect(spy).not.toHaveBeenCalled();
    });

    test('should not round a decimal lobby id to another game', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue({
        id: 1,
        username: 'testuser',
        permissions: [],
        sessionId: 1,
      });
      const spy = spyOn(service, 'shareCode').mockResolvedValue(false);

      await router.handle(
        new Request(
          'http://localhost/sharecode',
          json('PATCH', { lobbyId: 1.5, showCode: true }, authHeaders())
        )
      );

      expect(spy).not.toHaveBeenCalledWith(1, 1, true, expect.any(Object));
    });
  });
});
