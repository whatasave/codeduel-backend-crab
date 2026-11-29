import { afterEach, beforeAll, describe, expect, jest, spyOn, test } from 'bun:test';

import type { Database } from '@codeduel-backend-crab/database';

import type { User } from '@/route/user/data';

import type { Game, GameMode, GameOfUser, GameWithUserData, UpdateGameUser } from './data';
import { GameRepository } from './repository';
import { GameService } from './service';

describe('Route.Game.Service', () => {
  let repository: GameRepository;
  let service: GameService;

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
    repository = new GameRepository({} as Database);
    service = new GameService(repository);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('all', () => {
    test('should get all games', async () => {
      const spyAll = spyOn(repository, 'all').mockResolvedValue([mockGameWithUsers]);

      const games = await service.all();

      expect(spyAll).toHaveBeenCalledTimes(1);
      expect(games).toEqual([mockGameWithUsers]);
    });
  });

  describe('modes', () => {
    test('should get all game modes', async () => {
      const spyModes = spyOn(repository, 'modes').mockResolvedValue([mockMode]);

      const modes = await service.modes();

      expect(spyModes).toHaveBeenCalledTimes(1);
      expect(modes).toEqual([mockMode]);
    });
  });

  describe('create', () => {
    const createGame = {
      challengeId: 1,
      hostId: 1,
      modeId: 1,
      duration: 60,
      maxPlayers: 2,
      allowedLanguages: ['python', 'javascript'],
      userIds: [1],
    };

    test('should create a game', async () => {
      const spyCreate = spyOn(repository, 'create').mockResolvedValue(mockGameWithUsers);

      const game = await service.create(createGame);

      expect(game).toEqual(mockGameWithUsers);
      expect(spyCreate).toHaveBeenCalledWith(createGame);
    });

    test('should create a game with random challenge', async () => {
      const spyCreate = spyOn(repository, 'create').mockResolvedValue(mockGameWithUsers);

      const game = await service.create({ ...createGame, challengeId: undefined });

      expect(game).toEqual(mockGameWithUsers);
      expect(spyCreate).toHaveBeenCalledWith({ ...createGame, challengeId: undefined });
    });
  });

  describe('byId', () => {
    test('should get a game by id', async () => {
      const spyById = spyOn(repository, 'byId').mockResolvedValue(mockGameWithUsers);

      const game = await service.byId(1);

      expect(spyById).toHaveBeenCalledWith(1);
      expect(game).toEqual(mockGameWithUsers);
    });

    test('should return undefined if game not found', async () => {
      const spyById = spyOn(repository, 'byId').mockResolvedValue(undefined);

      const game = await service.byId(999);

      expect(spyById).toHaveBeenCalledWith(999);
      expect(game).toBeUndefined();
    });
  });

  describe('updateSubmission', () => {
    const updateGameUser: UpdateGameUser = {
      gameId: 1,
      userId: 1,
      testsPassed: 1,
      code: 'print("Hello, World!")',
      language: 'python',
      matchRank: 1,
    };

    test('should update game user submission', async () => {
      const spyUpdate = spyOn(repository, 'updateUser').mockResolvedValue(true);

      const updated = await service.updateSubmission(updateGameUser);

      expect(updated).toBeTrue();
      expect(spyUpdate).toHaveBeenCalledWith(updateGameUser, expect.any(String));
    });

    test('should return false if game user not found', async () => {
      const spyUpdate = spyOn(repository, 'updateUser').mockResolvedValue(false);

      const updated = await service.updateSubmission(updateGameUser);

      expect(updated).toBeFalse();
      expect(spyUpdate).toHaveBeenCalledWith(updateGameUser, expect.any(String));
    });
  });

  describe('shareCode', () => {
    const shareCode = {
      gameId: 1,
      userId: 1,
      showCode: true,
    };

    test('should share code', async () => {
      const spyShareCode = spyOn(repository, 'shareCode').mockResolvedValue(true);

      const updated = await service.shareCode(shareCode);

      expect(updated).toBeTrue();
      expect(spyShareCode).toHaveBeenCalledWith(shareCode);
    });

    test('should return false if game user not found', async () => {
      const spyShareCode = spyOn(repository, 'shareCode').mockResolvedValue(false);

      const updated = await service.shareCode(shareCode);

      expect(updated).toBeFalse();
      expect(spyShareCode).toHaveBeenCalledWith(shareCode);
    });
  });

  describe('endGame', () => {
    test('should end a game', async () => {
      const spyEndGame = spyOn(repository, 'endGame').mockResolvedValue('ended');

      const result = await service.endGame(1);

      expect(result).toBe('ended');
      expect(spyEndGame).toHaveBeenCalledWith(1);
    });

    test('should return not_found if game not found', async () => {
      const spyEndGame = spyOn(repository, 'endGame').mockResolvedValue('not_found');

      const result = await service.endGame(999);

      expect(result).toBe('not_found');
      expect(spyEndGame).toHaveBeenCalledWith(999);
    });

    test('should return already_ended if game already ended', async () => {
      const spyEndGame = spyOn(repository, 'endGame').mockResolvedValue('already_ended');

      const result = await service.endGame(1);

      expect(result).toBe('already_ended');
      expect(spyEndGame).toHaveBeenCalledWith(1);
    });
  });

  describe('byUserId', () => {
    test('should get games by user id', async () => {
      const spyByUserId = spyOn(repository, 'byUserId').mockResolvedValue([mockGamesOfUser]);

      const games = await service.byUserId(1);

      expect(spyByUserId).toHaveBeenCalledWith(1);
      expect(games).toEqual([mockGamesOfUser]);
    });

    test('should return empty array if no games found', async () => {
      const spyByUserId = spyOn(repository, 'byUserId').mockResolvedValue([]);

      const games = await service.byUserId(999);

      expect(spyByUserId).toHaveBeenCalledWith(999);
      expect(games).toEqual([]);
    });
  });
});
