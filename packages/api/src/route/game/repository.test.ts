import { beforeEach, describe, expect, test } from 'bun:test';

import type { Database } from '@codeduel-backend-crab/database';

import type { TestCase } from '@/route/challenge/data';
import { ChallengeRepository } from '@/route/challenge/repository';
import { UserRepository } from '@/route/user/repository';
import { setupTestDatabase } from '@/utils/test';

import type { CreateGame, Game } from './data';
import { GameRepository } from './repository';

describe('Route.Game.Repository', () => {
  let db: Database;
  let repository: GameRepository;
  let users: UserRepository;
  let challenges: ChallengeRepository;

  let createGame: CreateGame;

  beforeEach(async () => {
    db = await setupTestDatabase();
    repository = new GameRepository(db);
    users = new UserRepository(db);
    challenges = new ChallengeRepository(db);

    const host = await users.create({
      username: 'host',
    });

    const challenge = await challenges.create({
      ownerId: host.id,
      title: 'Test Challenge',
      description: 'This is a test challenge',
      content: 'print("Hello, World!")',
    });

    createGame = {
      challengeId: challenge.id,
      hostId: host.id,
      duration: 60,
      maxPlayers: 2,
      allowedLanguages: ['python', 'javascript'],
      userIds: [host.id],
    };
  });

  const createGamesWithTestCases = async (): Promise<{ first: Game; second: Game }> => {
    if (createGame.challengeId === undefined) throw new Error('Should never happen');
    const otherChallenge = await challenges.create({
      ownerId: createGame.hostId,
      title: 'Other Challenge',
      description: 'This is another challenge',
      content: 'print("Hello!")',
    });
    // Ids differ from the challenge ids and are inserted out of order on purpose.
    await db
      .insertInto('test_case')
      .values([
        { id: 106, challenge_id: otherChallenge.id, input: 'b-2', output: 'out-b2', hidden: false },
        { id: 105, challenge_id: otherChallenge.id, input: 'b-h', output: 'out-bh', hidden: true },
        { id: 104, challenge_id: otherChallenge.id, input: 'b-1', output: 'out-b1', hidden: false },
        {
          id: 103,
          challenge_id: createGame.challengeId,
          input: 'a-2',
          output: 'out-a2',
          hidden: false,
        },
        {
          id: 102,
          challenge_id: createGame.challengeId,
          input: 'a-h',
          output: 'out-ah',
          hidden: true,
        },
        {
          id: 101,
          challenge_id: createGame.challengeId,
          input: 'a-1',
          output: 'out-a1',
          hidden: false,
        },
      ])
      .execute();

    const { game: first } = await repository.create(createGame);
    const { game: second } = await repository.create({
      ...createGame,
      challengeId: otherChallenge.id,
    });
    return { first, second };
  };

  const firstTestCases = [
    { input: 'a-1', output: 'out-a1' },
    { input: 'a-2', output: 'out-a2' },
  ];
  const secondTestCases = [
    { input: 'b-1', output: 'out-b1' },
    { input: 'b-2', output: 'out-b2' },
  ];

  describe('create', () => {
    test('should create a game', async () => {
      const { game, users } = await repository.create(createGame);

      const { challengeId: _, hostId: __, userIds: ___, ...requiremets } = createGame;

      expect(game).toMatchObject(requiremets);
      expect(game.challenge.id).toBe(createGame.challengeId ?? -1);
      expect(game.host.id).toBe(createGame.hostId);
      if (createGame.userIds[0] === undefined) throw new Error('Should never happen');
      expect(users).toEqual([
        {
          userId: createGame.userIds[0],
          showCode: false,
          testsPassed: 0,
        },
      ]);

      await db
        .selectFrom('challenge')
        .where('id', '=', game.id)
        .selectAll()
        .executeTakeFirstOrThrow();

      const gameUsers = await db
        .selectFrom('game_user')
        .where('game_id', '=', game.id)
        .selectAll()
        .execute();

      expect(gameUsers).toHaveLength(1);
    });

    test('should create a game with random challenge', async () => {
      const { game, users } = await repository.create({ ...createGame, challengeId: undefined });

      const { challengeId: _, hostId: __, userIds: ___, ...requiremets } = createGame;
      expect(game).toMatchObject(requiremets);
      expect(game.host.id).toBe(createGame.hostId);
      if (createGame.userIds[0] === undefined) throw new Error('Should never happen');
      expect(users).toEqual([
        {
          userId: createGame.userIds[0],
          showCode: false,
          testsPassed: 0,
        },
      ]);

      await db
        .selectFrom('challenge')
        .where('id', '=', game.id)
        .selectAll()
        .executeTakeFirstOrThrow();

      const gameUsers = await db
        .selectFrom('game_user')
        .where('game_id', '=', game.id)
        .selectAll()
        .execute();

      expect(gameUsers).toHaveLength(1);
    });
  });

  describe('byId', () => {
    test('should get a challenge by id', async () => {
      const user = await users.create({
        username: 'test',
      });

      await challenges.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });

      const createGame: CreateGame = {
        hostId: user.id,
        challengeId: undefined,
        duration: 60,
        maxPlayers: 2,
        allowedLanguages: ['python', 'javascript'],
        userIds: [user.id],
      };

      const { game } = await repository.create(createGame);

      const foundGame = await repository.byId(game.id);

      if (!foundGame) throw new Error('Game not found');

      const { challengeId: _, hostId: __, userIds: ___, ...requiremets } = createGame;
      expect(foundGame.game).toMatchObject(requiremets);
      expect(foundGame.game.host.id).toBe(createGame.hostId);
      expect(foundGame.game.challenge.id).toBe(game.challenge.id);
    });

    test('should only return the visible test cases of the challenge, ordered by id', async () => {
      const { first, second } = await createGamesWithTestCases();

      const foundFirst = await repository.byId(first.id);
      const foundSecond = await repository.byId(second.id);

      expect(foundFirst?.game.challenge.testCases).toEqual(firstTestCases);
      expect(foundSecond?.game.challenge.testCases).toEqual(secondTestCases);
    });

    test('should return undefined if challenge not found', async () => {
      const user = await users.create({
        username: 'test',
      });

      await challenges.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });

      const createGame: CreateGame = {
        hostId: user.id,
        challengeId: undefined,
        duration: 60,
        maxPlayers: 2,
        allowedLanguages: ['python', 'javascript'],
        userIds: [user.id],
      };

      const { game } = await repository.create(createGame);

      const foundGame = await repository.byId(game.id + 1);

      expect(foundGame).toBeUndefined();
    });
  });

  describe('updateUser', () => {
    test('should update user in game', async () => {
      const { game, users } = await repository.create(createGame);

      if (!users[0]) throw new Error('User list is empty');

      await repository.updateUser(
        {
          gameId: game.id,
          userId: users[0].userId,
          code: 'print("Hello, World!")',
          language: 'python',
          testsPassed: 1,
        },
        new Date().toISOString()
      );

      const updatedGame = await repository.byId(game.id);
      if (!updatedGame) throw new Error('Game not found');

      const updatedUser = updatedGame.users[0];
      if (!updatedUser) throw new Error('User not found');

      expect(updatedUser.code).toBe('print("Hello, World!")');
      expect(updatedUser.language).toBe('python');
      expect(updatedUser.testsPassed).toBe(1);
      expect(updatedUser.submittedAt).toBeDefined();
      expect(updatedUser.userId).toBe(users[0].userId);
    });
  });

  describe('endGame', () => {
    test('should end game', async () => {
      const { game } = await repository.create(createGame);

      await repository.endGame(game.id);

      const endedGame = await repository.byId(game.id);
      if (!endedGame) throw new Error('Game not found');

      expect(endedGame.game.endedAt).toBeDefined();
    });
  });

  describe('shareCode', () => {
    test('should share code', async () => {
      const { game, users } = await repository.create(createGame);

      if (!users[0]) throw new Error('User list is empty');

      await repository.shareCode({
        gameId: game.id,
        userId: users[0].userId,
        showCode: true,
      });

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
    });

    test('should only return the visible test cases of each challenge, ordered by id', async () => {
      const { first, second } = await createGamesWithTestCases();

      const games = await repository.byUserId(createGame.hostId);

      expect(games).toHaveLength(2);
      const testCasesOf = (id: Game['id']): TestCase[] | undefined =>
        games.find(({ game }) => game.id === id)?.game.challenge.testCases;
      expect(testCasesOf(first.id)).toEqual(firstTestCases);
      expect(testCasesOf(second.id)).toEqual(secondTestCases);
    });
  });
});
