import { beforeEach, describe, expect, test } from 'bun:test';

import type { Database } from '@codeduel-backend-crab/database';

import { ChallengeRepository } from '@/route/challenge/repository';
import { UserRepository } from '@/route/user/repository';
import { setupTestDatabase } from '@/utils/test';

import type { CreateGame } from './data';
import { GameRepository } from './repository';

describe('Route.Game.Repository', () => {
  let db: Database;
  let repository: GameRepository;
  let users: UserRepository;
  let challenges: ChallengeRepository;

  let createGame: CreateGame;
  let hostId: number;
  let modeId: number;

  beforeEach(async () => {
    db = await setupTestDatabase();
    repository = new GameRepository(db);
    users = new UserRepository(db);
    challenges = new ChallengeRepository(db);

    const host = await users.create({
      username: 'host',
    });
    hostId = host.id;

    const challenge = await challenges.create({
      ownerId: host.id,
      title: 'Test Challenge',
      description: 'This is a test challenge',
      content: 'print("Hello, World!")',
    });

    const mode = await db
      .insertInto('game_mode')
      .values({ name: 'speed', description: 'The shortest time wins.' })
      .returningAll()
      .executeTakeFirstOrThrow();
    modeId = mode.id;

    createGame = {
      challengeId: challenge.id,
      hostId: host.id,
      modeId: mode.id,
      duration: 60,
      maxPlayers: 2,
      allowedLanguages: ['python', 'javascript'],
      userIds: [host.id],
    };
  });

  describe('modes', () => {
    test('should list all game modes', async () => {
      const modes = await repository.modes();

      expect(modes).toEqual([
        { id: modeId, name: 'speed', description: 'The shortest time wins.' },
      ]);
    });
  });

  describe('all', () => {
    test('should return all games', async () => {
      const created = await repository.create(createGame);
      const all = await repository.all();

      expect(all).toEqual([created]);
    });
  });

  describe('create', () => {
    test('should create a game', async () => {
      const { game, users: gameUsersList } = await repository.create(createGame);

      const {
        challengeId: _,
        hostId: __,
        modeId: ___,
        userIds: ____,
        ...requirements
      } = createGame;

      expect(game).toMatchObject(requirements);
      expect(game.challenge.id).toBe(createGame.challengeId ?? -1);
      expect(game.host.id).toBe(createGame.hostId);
      expect(game.mode).toEqual({
        id: modeId,
        name: 'speed',
        description: 'The shortest time wins.',
      });
      if (createGame.userIds[0] === undefined) throw new Error('Should never happen');
      expect(gameUsersList).toMatchObject([
        {
          user: { id: createGame.userIds[0], username: 'host' },
          showCode: false,
          testsPassed: 0,
        },
      ]);

      const gameUsers = await db
        .selectFrom('game_user')
        .where('game_id', '=', game.id)
        .selectAll()
        .execute();

      expect(gameUsers).toHaveLength(1);
    });

    test('should create a game with random challenge', async () => {
      const { game, users: gameUsersList } = await repository.create({
        ...createGame,
        challengeId: undefined,
      });

      const {
        challengeId: _,
        hostId: __,
        modeId: ___,
        userIds: ____,
        ...requirements
      } = createGame;
      expect(game).toMatchObject(requirements);
      expect(game.host.id).toBe(createGame.hostId);
      expect(gameUsersList).toMatchObject([
        {
          user: { id: hostId, username: 'host' },
          showCode: false,
          testsPassed: 0,
        },
      ]);
    });
  });

  describe('byId', () => {
    test('should get a game by id', async () => {
      const user = await users.create({
        username: 'test',
      });

      await challenges.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });

      const input: CreateGame = {
        hostId: user.id,
        challengeId: undefined,
        duration: 60,
        maxPlayers: 2,
        allowedLanguages: ['python', 'javascript'],
        userIds: [user.id],
      };

      const { game } = await repository.create(input);

      const foundGame = await repository.byId(game.id);

      if (!foundGame) throw new Error('Game not found');

      const { challengeId: _, hostId: __, userIds: ___, ...requirements } = input;
      expect(foundGame.game).toMatchObject(requirements);
      expect(foundGame.game.host.id).toBe(input.hostId);
      expect(foundGame.game.challenge.id).toBe(game.challenge.id);
    });

    test('should return undefined if game not found', async () => {
      const foundGame = await repository.byId(999_999);

      expect(foundGame).toBeUndefined();
    });
  });

  describe('updateUser', () => {
    test('should update user in game', async () => {
      const { game, users: gameUsers } = await repository.create(createGame);

      if (!gameUsers[0]) throw new Error('User list is empty');

      const updated = await repository.updateUser(
        {
          gameId: game.id,
          userId: gameUsers[0].user.id,
          code: 'print("Hello, World!")',
          language: 'python',
          testsPassed: 1,
          matchRank: 1,
        },
        new Date().toISOString()
      );

      expect(updated).toBeTrue();

      const updatedGame = await repository.byId(game.id);
      if (!updatedGame) throw new Error('Game not found');

      const updatedUser = updatedGame.users[0];
      if (!updatedUser) throw new Error('User not found');

      expect(updatedUser.code).toBe('print("Hello, World!")');
      expect(updatedUser.language).toBe('python');
      expect(updatedUser.testsPassed).toBe(1);
      expect(updatedUser.matchRank).toBe(1);
      expect(updatedUser.submittedAt).toBeDefined();
      expect(updatedUser.user.id).toBe(gameUsers[0].user.id);
    });

    test('should return false when game user does not exist', async () => {
      const updated = await repository.updateUser(
        {
          gameId: 999_999,
          userId: hostId,
          code: 'code',
          language: 'python',
          testsPassed: 0,
        },
        new Date().toISOString()
      );

      expect(updated).toBeFalse();
    });
  });

  describe('endGame', () => {
    test('should end game and reject ending twice', async () => {
      const { game } = await repository.create(createGame);

      expect(await repository.endGame(game.id)).toBe('ended');
      expect(await repository.endGame(game.id)).toBe('already_ended');
      expect(await repository.endGame(999_999)).toBe('not_found');

      const endedGame = await repository.byId(game.id);
      if (!endedGame) throw new Error('Game not found');

      expect(endedGame.game.endedAt).toBeDefined();
    });
  });

  describe('shareCode', () => {
    test('should share code', async () => {
      const { game, users: gameUsers } = await repository.create(createGame);

      if (!gameUsers[0]) throw new Error('User list is empty');

      const updated = await repository.shareCode({
        gameId: game.id,
        userId: gameUsers[0].user.id,
        showCode: true,
      });

      expect(updated).toBeTrue();

      const updatedGame = await repository.byId(game.id);
      if (!updatedGame) throw new Error('Game not found');

      const updatedUser = updatedGame.users[0];
      if (!updatedUser) throw new Error('User not found');

      expect(updatedUser.showCode).toBe(true);
    });
  });

  describe('byUserId', () => {
    test('should get games by user id', async () => {
      const user = await users.byUsername('host');
      if (!user) throw new Error('User not found');

      await repository.create(createGame);

      const games = await repository.byUserId(user.id);

      if (!games[0]) throw new Error('Game not found');

      expect(games[0].game.host.id).toBe(user.id);
      expect(games[0].user.user.id).toBe(user.id);
    });
  });
});
