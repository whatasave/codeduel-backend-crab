import { beforeEach, describe, expect, test } from 'bun:test';

import type { Database } from '@codeduel-backend-crab/database';

import { UserRepository } from '@/route/user/repository';
import { setupTestDatabase } from '@/utils/test';

import type { CreateChallenge } from './data';
import { ChallengeRepository } from './repository';

describe('Route.Challenge.Repository', () => {
  let db: Database;
  let repository: ChallengeRepository;
  let users: UserRepository;

  beforeEach(async () => {
    db = await setupTestDatabase();
    repository = new ChallengeRepository(db);
    users = new UserRepository(db);
  });

  describe('create', () => {
    let createChallenge: CreateChallenge;

    beforeEach(async () => {
      const user = await users.create({
        username: 'test',
      });
      createChallenge = {
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      };
    });

    test('should create a challenge', async () => {
      const challenge = await repository.create(createChallenge);

      expect(challenge).toMatchObject(createChallenge);

      await db
        .selectFrom('challenge')
        .where('id', '=', challenge.id)
        .selectAll()
        .executeTakeFirstOrThrow();
    });
  });

  describe('byId', () => {
    test('should get a challenge by id', async () => {
      const user = await users.create({
        username: 'test',
      });

      const createChallenge = {
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      };

      const challenge = await repository.create({ ...createChallenge, ownerId: user.id });

      await db
        .insertInto('test_case')
        .values([
          { challenge_id: challenge.id, input: '1 2', output: '3', hidden: false },
          { challenge_id: challenge.id, input: '4 5', output: '9', hidden: true },
        ])
        .execute();

      const foundChallenge = await repository.byId(challenge.id);

      expect(foundChallenge).toMatchObject({
        ...createChallenge,
        testCases: [{ input: '1 2', output: '3' }],
      });
    });

    test('should return test cases ordered by id', async () => {
      const user = await users.create({ username: 'test' });
      const challenge = await repository.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });
      await db
        .insertInto('test_case')
        .values([
          { id: 104, challenge_id: challenge.id, input: 'hid-2', output: 'out-h2', hidden: true },
          { id: 103, challenge_id: challenge.id, input: 'vis-2', output: 'out-2', hidden: false },
          { id: 102, challenge_id: challenge.id, input: 'hid-1', output: 'out-h1', hidden: true },
          { id: 101, challenge_id: challenge.id, input: 'vis-1', output: 'out-1', hidden: false },
        ])
        .execute();

      const found = await repository.byId(challenge.id);

      expect(found?.testCases).toEqual([
        { input: 'vis-1', output: 'out-1' },
        { input: 'vis-2', output: 'out-2' },
      ]);
    });

    test('should return undefined if challenge not found', async () => {
      const user = await users.create({
        username: 'test',
      });

      const challenge = await repository.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });

      const foundChallenge = await repository.byId(challenge.id + 1);

      expect(foundChallenge).toBeUndefined();
    });
  });

  describe('all', () => {
    test('should get all challenges', async () => {
      const user = await users.create({
        username: 'test',
      });

      const created = await Promise.all([
        repository.create({
          ownerId: user.id,
          title: 'Test Challenge 1',
          description: 'This is a test challenge 1',
          content: 'print("Hello, World!")',
        }),
        repository.create({
          ownerId: user.id,
          title: 'Test Challenge 2',
          description: 'This is a test challenge 2',
          content: 'print("Hello, World!")',
        }),
      ]);

      await db
        .insertInto('test_case')
        .values([
          { challenge_id: created[0].id, input: 'in-1', output: 'out-1', hidden: false },
          { challenge_id: created[0].id, input: 'in-2', output: 'out-2', hidden: true },
        ])
        .execute();

      const all = await repository.all();

      expect(all).toEqual(
        created.map((c, index) => {
          const { ownerId: _, ...rest } = c;
          return { ...rest, owner: user, testCaseCount: index === 0 ? 2 : 0 };
        })
      );
    });
  });

  describe('update', () => {
    test('should update a challenge', async () => {
      const user = await users.create({
        username: 'test',
      });

      const challenge = await repository.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });

      const updatedChallenge = await repository.update({
        id: challenge.id,
        title: 'Updated Challenge',
        description: 'This is an updated test challenge',
        content: 'print("Hello, Updated World!")',
      });

      expect(updatedChallenge).toMatchObject({
        id: challenge.id,
        title: 'Updated Challenge',
        description: 'This is an updated test challenge',
        content: 'print("Hello, Updated World!")',
      });
    });

    test('should return undefined on update not found', async () => {
      const user = await users.create({
        username: 'test',
      });

      const challenge = await repository.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });

      const updatedChallenge = await repository.update({
        id: challenge.id + 1,
        title: 'Updated Challenge',
        description: 'This is an updated test challenge',
        content: 'print("Hello, Updated World!")',
      });

      expect(updatedChallenge).toBeUndefined();
    });
  });

  describe('delete', () => {
    test('should delete a challenge', async () => {
      const user = await users.create({
        username: 'test',
      });

      const challenge = await repository.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });

      const deleted = await repository.delete(challenge.id);

      expect(deleted).toBe(true);

      const foundChallenge = await repository.byId(challenge.id);
      expect(foundChallenge).toBeUndefined();

      const all = await repository.all();
      expect(all).toEqual([]);
    });
  });

  describe('random', () => {
    test('should get a random challenge', async () => {
      const user = await users.create({
        username: 'test',
      });

      const created = await Promise.all([
        repository.create({
          ownerId: user.id,
          title: 'Test Challenge 1',
          description: 'This is a test challenge 1',
          content: 'print("Hello, World!")',
        }),
        repository.create({
          ownerId: user.id,
          title: 'Test Challenge 2',
          description: 'This is a test challenge 2',
          content: 'print("Hello, World!")',
        }),
      ]);
      await db
        .insertInto('test_case')
        .values([
          { challenge_id: created[0].id, input: 'vis-1', output: 'out-1', hidden: false },
          { challenge_id: created[0].id, input: 'hid-1', output: 'out-h1', hidden: true },
          { challenge_id: created[1].id, input: 'vis-2', output: 'out-2', hidden: false },
        ])
        .execute();

      const randomChallenge = await repository.random();
      expect(randomChallenge).toBeDefined();
      if (!randomChallenge) throw new Error('Expected random challenge');
      expect(created.map((c) => c.id)).toContain(randomChallenge.id);
      if (randomChallenge.id === created[0].id) {
        expect(randomChallenge.testCases).toEqual([{ input: 'vis-1', output: 'out-1' }]);
        expect(randomChallenge.hiddenTestCases).toEqual([{ input: 'hid-1', output: 'out-h1' }]);
      } else {
        expect(randomChallenge.testCases).toEqual([{ input: 'vis-2', output: 'out-2' }]);
        expect(randomChallenge.hiddenTestCases).toEqual([]);
      }
    });

    test('should return test cases ordered by id', async () => {
      const user = await users.create({ username: 'test' });
      const challenge = await repository.create({
        ownerId: user.id,
        title: 'Test Challenge',
        description: 'This is a test challenge',
        content: 'print("Hello, World!")',
      });
      await db
        .insertInto('test_case')
        .values([
          { id: 104, challenge_id: challenge.id, input: 'hid-2', output: 'out-h2', hidden: true },
          { id: 103, challenge_id: challenge.id, input: 'vis-2', output: 'out-2', hidden: false },
          { id: 102, challenge_id: challenge.id, input: 'hid-1', output: 'out-h1', hidden: true },
          { id: 101, challenge_id: challenge.id, input: 'vis-1', output: 'out-1', hidden: false },
        ])
        .execute();

      const found = await repository.random();

      expect(found?.testCases).toEqual([
        { input: 'vis-1', output: 'out-1' },
        { input: 'vis-2', output: 'out-2' },
      ]);
      expect(found?.hiddenTestCases).toEqual([
        { input: 'hid-1', output: 'out-h1' },
        { input: 'hid-2', output: 'out-h2' },
      ]);
    });

    test('should return undefined if no challenges exist', async () => {
      const randomChallenge = await repository.random();
      expect(randomChallenge).toBeUndefined();
    });
  });
});
