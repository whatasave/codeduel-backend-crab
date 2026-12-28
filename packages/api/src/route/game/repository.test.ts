import { beforeEach, describe, expect, test } from 'bun:test';

import type { Database } from '@codeduel-backend-crab/database';

import type { TestCase } from '@/route/challenge/data';
import { ChallengeRepository } from '@/route/challenge/repository';
import { UserRepository } from '@/route/user/repository';
import { setupTestDatabase } from '@/utils/test';

import type { CreateGame, Game, GameUser } from './data';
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

  const createSharedAndPrivateGames = async (): Promise<{ shared: Game; hidden: Game }> => {
    const { game: shared } = await repository.create(createGame);
    const { game: hidden } = await repository.create(createGame);
    for (const { id: gameId } of [shared, hidden]) {
      await repository.updateUser(
        { gameId, userId: hostId, code: 'secret', language: 'python', testsPassed: 1 },
        new Date().toISOString()
      );
    }
    await repository.shareCode({ gameId: shared.id, userId: hostId, showCode: true });
    return { shared, hidden };
  };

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

    test('should return the most recent games first', async () => {
      const { game: first } = await repository.create(createGame);
      const { game: second } = await repository.create(createGame);
      const { game: third } = await repository.create(createGame);

      const all = await repository.all();

      expect(all.map(({ game }) => game.id)).toEqual([third.id, second.id, first.id]);
    });

    test('should only return the visible test cases of each challenge, ordered by id', async () => {
      await createGamesWithTestCases();

      const all = await repository.all();

      expect(all.map(({ game }) => game.challenge.testCases)).toEqual([
        secondTestCases,
        firstTestCases,
      ]);
    });

    test('should only return the code of users who share it', async () => {
      const { shared, hidden } = await createSharedAndPrivateGames();

      const all = await repository.all();

      const codesOf = (id: Game['id']): (string | undefined)[] | undefined =>
        all.find(({ game }) => game.id === id)?.users.map(({ code }) => code);
      expect(codesOf(shared.id)).toEqual(['secret']);
      expect(codesOf(hidden.id)).toEqual([undefined]);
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

    test('should return no mode if the game has none', async () => {
      const { game } = await repository.create({ ...createGame, modeId: undefined });

      const foundGame = await repository.byId(game.id);

      expect(foundGame?.game.id).toBe(game.id);
      expect(foundGame?.game.mode).toBeUndefined();
    });

    test('should only return the visible test cases of the challenge, ordered by id', async () => {
      const { first, second } = await createGamesWithTestCases();

      const foundFirst = await repository.byId(first.id);
      const foundSecond = await repository.byId(second.id);

      expect(foundFirst?.game.challenge.testCases).toEqual(firstTestCases);
      expect(foundSecond?.game.challenge.testCases).toEqual(secondTestCases);
    });

    test('should only return the code of users who share it', async () => {
      const { shared, hidden } = await createSharedAndPrivateGames();

      const foundShared = await repository.byId(shared.id);
      const foundHidden = await repository.byId(hidden.id);

      expect(foundShared?.users.map(({ code }) => code)).toEqual(['secret']);
      expect(foundHidden?.users.map(({ code }) => code)).toEqual([undefined]);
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

      const saved = await db
        .selectFrom('game_user')
        .where('game_id', '=', game.id)
        .where('user_id', '=', gameUsers[0].user.id)
        .select('code')
        .executeTakeFirstOrThrow();

      expect(saved.code).toBe('print("Hello, World!")');
      expect(updatedUser.code).toBeUndefined();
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

    test('should return false when game user does not exist', async () => {
      const updated = await repository.shareCode({
        gameId: 999_999,
        userId: hostId,
        showCode: true,
      });

      expect(updated).toBeFalse();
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

    test('should only return the visible test cases of each challenge, ordered by id', async () => {
      const { first, second } = await createGamesWithTestCases();

      const games = await repository.byUserId(createGame.hostId);

      expect(games).toHaveLength(2);
      const testCasesOf = (id: Game['id']): TestCase[] | undefined =>
        games.find(({ game }) => game.id === id)?.game.challenge.testCases;
      expect(testCasesOf(first.id)).toEqual(firstTestCases);
      expect(testCasesOf(second.id)).toEqual(secondTestCases);
    });

    test('should only return the code of users who share it', async () => {
      const { shared, hidden } = await createSharedAndPrivateGames();

      const games = await repository.byUserId(hostId);

      expect(games).toHaveLength(2);
      const userOf = (id: Game['id']): GameUser | undefined =>
        games.find(({ game }) => game.id === id)?.user;
      expect(userOf(shared.id)?.code).toBe('secret');
      expect(userOf(hidden.id)?.showCode).toBeFalse();
      expect(userOf(hidden.id)?.code).toBeUndefined();
    });
  });
});
