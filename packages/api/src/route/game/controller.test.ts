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
import type { CreateGame, Game, GameOfUser, GameWithUserData, UpdateGameUser } from './data';
import type { GameRepository } from './repository';
import { GameService } from './service';

describe('Route.Game.Controller', () => {
  let service: GameService;
  let authService: AuthService;
  let controller: GameController;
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

  const mockGame: Game = {
    id: 1,
    host: {
      id: 1,
      username: 'testuser',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    challenge: {
      id: 1,
      title: 'Test Challenge',
      description: 'This is a test challenge',
      content: 'print("Hello, World!")',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      owner: {
        id: 1,
        username: 'testuser',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      testCases: [
        {
          input: 'input',
          output: 'output',
        },
      ],
    },
    duration: 60,
    allowedLanguages: ['python', 'javascript'],
    maxPlayers: 2,
  };

  const mockGameWithUsers: GameWithUserData = {
    game: mockGame,
    users: [
      {
        userId: 1,
        showCode: false,
        testsPassed: 0,
        code: 'print("Hello, World!")',
      },
    ],
  };

  const mockGamesOfUser: GameOfUser = {
    game: mockGame,
    user: {
      userId: 1,
      showCode: false,
      testsPassed: 0,
      code: 'print("Hello, World!")',
    },
  };

  beforeAll(async () => {
    authService = new AuthService(
      {} as AuthRepository,
      new PermissionService({} as PermissionRepository),
      authConfig
    );
    service = new GameService({} as GameRepository);
    controller = new GameController(
      service,
      new AuthMiddleware(authService),
      Logger.create({ level: 'silent', serviceName: 'test' })
    );
    router = Router.from(controller.setup());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('byId', () => {
    test('should return 200 if game found', async () => {
      const spyById = spyOn(service, 'byId').mockResolvedValue(mockGameWithUsers);

      const result = await router.handle(new Request('http://localhost/1', { method: 'GET' }));

      expect(spyById).toHaveBeenCalledTimes(1);
      expect(spyById).toHaveBeenCalledWith(1, expect.any(Object));
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual(mockGameWithUsers);
    });

    test('should return 404 if game not found', async () => {
      const spyById = spyOn(service, 'byId').mockResolvedValue(undefined);

      const result = await router.handle(new Request('http://localhost/999', { method: 'GET' }));

      expect(spyById).toHaveBeenCalledTimes(1);
      expect(spyById).toHaveBeenCalledWith(999, expect.any(Object));
      expect(result.status).toBe(404);
      expect(result.body).toBeNull();
    });
  });

  describe('create', () => {
    const createGame: CreateGame = {
      challengeId: 1,
      hostId: 1,
      duration: 60,
      maxPlayers: 2,
      allowedLanguages: ['python', 'javascript'],
      userIds: [1],
    };

    test('should return 201 if game created', async () => {
      const spyCreate = spyOn(service, 'create').mockResolvedValue(mockGameWithUsers);

      const result = await router.handle(
        new Request('http://localhost/', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(createGame),
        })
      );

      expect(spyCreate).toHaveBeenCalledTimes(1);
      expect(spyCreate).toHaveBeenCalledWith(createGame, expect.any(Object));
      expect(result.status).toBe(201);
      expect(await result.json()).toEqual(mockGameWithUsers);
    });
  });

  describe('submit', () => {
    const updateGameUser: UpdateGameUser = {
      gameId: 1,
      userId: 1,
      code: 'print("Hello, World!")',
      language: 'python',
      testsPassed: 1,
    };

    test('should return 204 if submission updated', async () => {
      const spyUpdateSubmission = spyOn(service, 'updateSubmission').mockResolvedValue();

      const result = await router.handle(
        new Request('http://localhost/submit', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(updateGameUser),
        })
      );

      expect(spyUpdateSubmission).toHaveBeenCalledTimes(1);
      expect(spyUpdateSubmission).toHaveBeenCalledWith(updateGameUser, expect.any(Object));
      expect(result.status).toBe(204);
      expect(result.body).toBeNull();
    });
  });

  describe('endGame', () => {
    test('should return 204 if game ended', async () => {
      const spyEndGame = spyOn(service, 'endGame').mockResolvedValue();

      const result = await router.handle(new Request('http://localhost/1/end', { method: 'POST' }));

      expect(spyEndGame).toHaveBeenCalledTimes(1);
      expect(spyEndGame).toHaveBeenCalledWith(1, expect.any(Object));
      expect(result.status).toBe(204);
      expect(result.body).toBeNull();
    });
  });

  describe('shareCode', () => {
    const shareCodeBody = {
      gameId: 1,
      showCode: true,
    };

    test('should return 204 if code shared', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue({
        id: 1,
        username: 'testuser',
        permissions: [],
        sessionId: 1,
      });
      const spyShareCode = spyOn(service, 'shareCode').mockResolvedValue();
      const csrfToken = authService.csrfToken(1);

      const result = await router.handle(
        new Request('http://localhost/sharecode', {
          method: 'POST',
          headers: new Headers({
            'Content-Type': 'application/json',
            cookie: `${authConfig.accessToken.cookie.name}=access-token; ${authConfig.csrfToken.cookie.name}=${csrfToken}`,
            [authConfig.csrfToken.headerName]: csrfToken,
          }),
          body: JSON.stringify(shareCodeBody),
        })
      );

      expect(spyShareCode).toHaveBeenCalledTimes(1);
      expect(spyShareCode).toHaveBeenCalledWith(
        { ...shareCodeBody, userId: 1 },
        expect.any(Object)
      );
      expect(result.status).toBe(204);
      expect(result.body).toBeNull();
    });

    test('should ignore userId in the body', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue({
        id: 1,
        username: 'testuser',
        permissions: [],
        sessionId: 1,
      });
      const spyShareCode = spyOn(service, 'shareCode').mockResolvedValue();
      const csrfToken = authService.csrfToken(1);

      const result = await router.handle(
        new Request('http://localhost/sharecode', {
          method: 'POST',
          headers: new Headers({
            'Content-Type': 'application/json',
            cookie: `${authConfig.accessToken.cookie.name}=access-token; ${authConfig.csrfToken.cookie.name}=${csrfToken}`,
            [authConfig.csrfToken.headerName]: csrfToken,
          }),
          body: JSON.stringify({ ...shareCodeBody, userId: 2 }),
        })
      );

      expect(spyShareCode).toHaveBeenCalledTimes(1);
      expect(spyShareCode.mock.calls[0]?.[0].userId).toBe(1);
      expect(result.status).toBe(204);
    });

    test('should return 401 when unauthenticated', async () => {
      const spyShareCode = spyOn(service, 'shareCode');

      const result = await router.handle(
        new Request('http://localhost/sharecode', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(shareCodeBody),
        })
      );

      expect(result.status).toBe(401);
      expect(spyShareCode).not.toHaveBeenCalled();
    });

    test('should return 403 when CSRF token is missing', async () => {
      spyOn(authService, 'verifySession').mockResolvedValue({
        id: 1,
        username: 'testuser',
        permissions: [],
        sessionId: 1,
      });
      const spyShareCode = spyOn(service, 'shareCode');

      const result = await router.handle(
        new Request('http://localhost/sharecode', {
          method: 'POST',
          headers: new Headers({
            'Content-Type': 'application/json',
            cookie: `${authConfig.accessToken.cookie.name}=access-token`,
          }),
          body: JSON.stringify(shareCodeBody),
        })
      );

      expect(result.status).toBe(403);
      expect(spyShareCode).not.toHaveBeenCalled();
    });
  });

  describe('byUserId', () => {
    test('should return 200 if games found for user', async () => {
      const spyByUserId = spyOn(service, 'byUserId').mockResolvedValue([mockGamesOfUser]);

      const result = await router.handle(new Request('http://localhost/user/1', { method: 'GET' }));

      expect(spyByUserId).toHaveBeenCalledTimes(1);
      expect(spyByUserId).toHaveBeenCalledWith(1, expect.any(Object));
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual([mockGamesOfUser]);
    });
  });
});
