import { describe, test, jest, expect, afterEach, spyOn, beforeAll } from 'bun:test';

import { Logger } from '@codeduel-backend-crab/logger';
import { Router } from '@glass-cannon/router';

import type { User } from '@/route/user/data';

import { GameController } from './controller';
import type {
  CreateGame,
  Game,
  GameMode,
  GameOfUser,
  GameWithUserData,
  UpdateGameUser,
} from './data';
import type { GameRepository } from './repository';
import { GameService } from './service';

describe('Route.Game.Controller', () => {
  let service: GameService;
  let controller: GameController;
  let router: Router;

  const mockUser: User = {
    id: 1,
    username: 'testuser',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const mockMode: GameMode = {
    id: 1,
    name: 'speed',
    description: 'The shortest time wins.',
  };

  const mockGame: Game = {
    id: 1,
    host: mockUser,
    mode: mockMode,
    challenge: {
      id: 1,
      title: 'Test Challenge',
      description: 'This is a test challenge',
      content: 'print("Hello, World!")',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      owner: mockUser,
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
        user: mockUser,
        showCode: false,
        testsPassed: 0,
        code: 'print("Hello, World!")',
      },
    ],
  };

  const mockGamesOfUser: GameOfUser = {
    game: mockGame,
    user: {
      user: mockUser,
      showCode: false,
      testsPassed: 0,
      code: 'print("Hello, World!")',
    },
  };

  beforeAll(async () => {
    service = new GameService({} as GameRepository);
    controller = new GameController(
      service,
      Logger.create({ level: 'silent', serviceName: 'test' })
    );
    router = Router.from(controller.setup());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('all', () => {
    test('should return 200 with all games', async () => {
      const spyAll = spyOn(service, 'all').mockResolvedValue([mockGameWithUsers]);

      const result = await router.handle(new Request('http://localhost/', { method: 'GET' }));

      expect(spyAll).toHaveBeenCalledTimes(1);
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual([mockGameWithUsers]);
    });
  });

  describe('modes', () => {
    test('should return 200 with all game modes', async () => {
      const spyModes = spyOn(service, 'modes').mockResolvedValue([mockMode]);

      const result = await router.handle(new Request('http://localhost/modes', { method: 'GET' }));

      expect(spyModes).toHaveBeenCalledTimes(1);
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual([mockMode]);
    });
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

    test.each(['1.5', '99999999999'])('should return 400 if id is %s', async (id) => {
      const spy = spyOn(service, 'byId');

      const result = await router.handle(new Request(`http://localhost/${id}`, { method: 'GET' }));

      expect(result.status).toBe(400);
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    const createGame: CreateGame = {
      challengeId: 1,
      hostId: 1,
      modeId: 1,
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
      matchRank: 1,
    };

    test('should return 204 if submission updated', async () => {
      const spyUpdateSubmission = spyOn(service, 'updateSubmission').mockResolvedValue(true);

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

    test('should return 404 if game user not found', async () => {
      spyOn(service, 'updateSubmission').mockResolvedValue(false);

      const result = await router.handle(
        new Request('http://localhost/submit', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(updateGameUser),
        })
      );

      expect(result.status).toBe(404);
    });
  });

  describe('endGame', () => {
    test('should return 204 if game ended', async () => {
      const spyEndGame = spyOn(service, 'endGame').mockResolvedValue('ended');

      const result = await router.handle(new Request('http://localhost/1/end', { method: 'POST' }));

      expect(spyEndGame).toHaveBeenCalledTimes(1);
      expect(spyEndGame).toHaveBeenCalledWith(1, expect.any(Object));
      expect(result.status).toBe(204);
      expect(result.body).toBeNull();
    });

    test('should return 404 if game not found', async () => {
      spyOn(service, 'endGame').mockResolvedValue('not_found');

      const result = await router.handle(
        new Request('http://localhost/999/end', { method: 'POST' })
      );

      expect(result.status).toBe(404);
    });

    test('should return 409 if game already ended', async () => {
      spyOn(service, 'endGame').mockResolvedValue('already_ended');

      const result = await router.handle(new Request('http://localhost/1/end', { method: 'POST' }));

      expect(result.status).toBe(409);
    });

    test.each(['1.5', '99999999999'])('should return 400 if id is %s', async (id) => {
      const spy = spyOn(service, 'endGame');

      const result = await router.handle(
        new Request(`http://localhost/${id}/end`, { method: 'POST' })
      );

      expect(result.status).toBe(400);
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('shareCode', () => {
    const shareCode = {
      gameId: 1,
      userId: 1,
      showCode: true,
    };

    test('should return 204 if code shared', async () => {
      const spyShareCode = spyOn(service, 'shareCode').mockResolvedValue(true);

      const result = await router.handle(
        new Request('http://localhost/sharecode', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(shareCode),
        })
      );

      expect(spyShareCode).toHaveBeenCalledTimes(1);
      expect(spyShareCode).toHaveBeenCalledWith(shareCode, expect.any(Object));
      expect(result.status).toBe(204);
      expect(result.body).toBeNull();
    });

    test('should return 404 if game user not found', async () => {
      spyOn(service, 'shareCode').mockResolvedValue(false);

      const result = await router.handle(
        new Request('http://localhost/sharecode', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(shareCode),
        })
      );

      expect(result.status).toBe(404);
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

    test.each(['1.5', '99999999999'])('should return 400 if id is %s', async (id) => {
      const spy = spyOn(service, 'byUserId');

      const result = await router.handle(
        new Request(`http://localhost/user/${id}`, { method: 'GET' })
      );

      expect(result.status).toBe(400);
      expect(spy).not.toHaveBeenCalled();
    });
  });
});
